import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  forwardRef,
  type MouseEvent,
  type TouchEvent,
} from 'react';
import { Chart, registerables } from 'chart.js';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Eye,
  FileDown,
  Trash2,
} from 'lucide-react';
import {
  BASE_PROTOCOLS,
  calculateAgeFromBirthDate,
  getWorkAreaLabel,
  type AptitudeStatus,
  type CertificateRecord,
  type ProtocolTemplates,
  type RiskType,
  type UserAccount,
  type WorkerProfile,
} from '../types/sso';
import { daysUntilExpiry, ValidityBadge } from './SsoDashboard';
import { AutocompleteInput, AutocompleteTextarea } from './AutocompleteInput';
import {
  loadFieldHistory,
  mergeUniquePhrases,
  recordFieldPhrase,
  recordFieldPhrases,
  removeFieldPhrase,
} from '../utils/fieldSuggestions';

Chart.register(...registerables);

interface SignaturePadHandle {
  clear: () => void;
  getDataUrl: () => string | null;
  hasStrokes: () => boolean;
}

const SignaturePad = forwardRef<
  SignaturePadHandle,
  { onDrawStart?: () => void }
>(function SignaturePad({ onDrawStart }, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasStrokesRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      if (hasStrokesRef.current) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && canvas.width !== Math.round(rect.width)) {
        canvas.width = Math.round(rect.width);
        canvas.height = Math.round(rect.height);
      }
    };
    resize();
    window.addEventListener('resize', resize);
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (observer) observer.observe(canvas);
    return () => {
      window.removeEventListener('resize', resize);
      if (observer) observer.disconnect();
    };
  }, []);

  useImperativeHandle(ref, () => ({
    clear() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      hasStrokesRef.current = false;
    },
    getDataUrl() {
      const canvas = canvasRef.current;
      if (!canvas || !hasStrokesRef.current) return null;
      const tmp = document.createElement('canvas');
      tmp.width = 300;
      tmp.height = 100;
      const tCtx = tmp.getContext('2d');
      if (tCtx) tCtx.drawImage(canvas, 0, 0, 300, 100);
      return tmp.toDataURL('image/png');
    },
    hasStrokes() {
      return hasStrokesRef.current;
    },
  }));

  const getPos = (
    e: MouseEvent<HTMLCanvasElement> | TouchEvent<HTMLCanvasElement>
  ) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    if ('touches' in e && e.touches[0]) {
      return {
        x: e.touches[0].clientX - rect.left,
        y: e.touches[0].clientY - rect.top,
      };
    }
    const me = e as MouseEvent<HTMLCanvasElement>;
    return { x: me.clientX - rect.left, y: me.clientY - rect.top };
  };

  const handleStart = (
    e: MouseEvent<HTMLCanvasElement> | TouchEvent<HTMLCanvasElement>
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    hasStrokesRef.current = true;
    if (onDrawStart) onDrawStart();
    const pos = getPos(e);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  };

  const handleMove = (
    e: MouseEvent<HTMLCanvasElement> | TouchEvent<HTMLCanvasElement>
  ) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pos = getPos(e);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0b2545';
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const handleEnd = () => {
    drawingRef.current = false;
  };

  return (
    <canvas
      ref={canvasRef}
      onMouseDown={handleStart}
      onMouseMove={handleMove}
      onMouseUp={handleEnd}
      onMouseLeave={handleEnd}
      onTouchStart={handleStart}
      onTouchMove={handleMove}
      onTouchEnd={handleEnd}
      className="sig-pad w-full h-24 bg-slate-50 border border-dashed border-slate-300 dark:border-slate-600 rounded-lg"
    />
  );
});

interface CertificateFormProps {
  initialCert: CertificateRecord | null;
  prefillWorker: WorkerProfile | null;
  records: CertificateRecord[];
  isDark: boolean;
  nextRegNumber: string;
  workers: WorkerProfile[];
  protocolTemplates: ProtocolTemplates;
  currentUser: UserAccount;
  onSaveTemplates: (templates: ProtocolTemplates) => Promise<void>;
  onRestoreDefaultTemplates: () => Promise<void>;
  onSaveCertificate: (cert: CertificateRecord, downloadPdf: boolean) => Promise<void>;
  onOpenPreview: (cert: CertificateRecord) => void;
  onDownloadPdf: (cert: CertificateRecord) => void;
  onViewAllRecords: () => void;
  onCancel: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function computeExpiry(issueDate: string, validityType: string): string {
  if (!issueDate) return '';
  const d = new Date(`${issueDate}T00:00:00`);
  if (validityType === '1_day') {
    d.setDate(d.getDate() + 1);
  } else {
    d.setMonth(d.getMonth() + parseInt(validityType, 10));
  }
  return d.toISOString().split('T')[0];
}

export function CertificateForm({
  initialCert,
  prefillWorker,
  records,
  isDark,
  nextRegNumber,
  workers,
  protocolTemplates,
  currentUser,
  onSaveTemplates,
  onRestoreDefaultTemplates,
  onSaveCertificate,
  onOpenPreview,
  onDownloadPdf,
  onViewAllRecords,
  onCancel,
  onNotify,
}: CertificateFormProps) {
  const todayStr = new Date().toISOString().split('T')[0];

  const [showAnalyticsTab, setShowAnalyticsTab] = useState(false);
  const risksCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const aptCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const risksChartRef = useRef<Chart | null>(null);
  const aptChartRef = useRef<Chart | null>(null);

  const [openSections, setOpenSections] = useState({
    trabajador: false,
    signos: false,
    evaluaciones: false,
    aptitud: false,
  });

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const kpiStats = useMemo(() => {
    let el = 0;
    let al = 0;
    let cf = 0;
    let aptos = 0;
    let rest = 0;
    let noApto = 0;
    let expiring = 0;
    let expired = 0;

    records.forEach((r) => {
      if ((r.risks || []).includes('electrico')) el++;
      if ((r.risks || []).includes('alturas')) al++;
      if ((r.risks || []).includes('confinados')) cf++;

      const d = daysUntilExpiry(r.expiryDate);
      if (d < 0) expired++;
      else if (d <= 30) expiring++;

      if (r.aptitude === 'APTO' && d >= 0) aptos++;
      if (r.aptitude === 'APTO CON RESTRICCIONES') rest++;
      else if (r.aptitude !== 'APTO') noApto++;
    });

    const aptosPct = records.length ? Math.round((aptos / records.length) * 100) : 0;
    return { el, al, cf, aptos, rest, noApto, expiring, expired, aptosPct };
  }, [records]);

  useEffect(() => {
    if (!showAnalyticsTab) {
      if (risksChartRef.current) {
        risksChartRef.current.destroy();
        risksChartRef.current = null;
      }
      if (aptChartRef.current) {
        aptChartRef.current.destroy();
        aptChartRef.current = null;
      }
      return;
    }

    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark
      ? 'rgba(148, 163, 184, 0.15)'
      : 'rgba(203, 213, 225, 0.5)';

    if (risksCanvasRef.current) {
      if (risksChartRef.current) risksChartRef.current.destroy();
      risksChartRef.current = new Chart(risksCanvasRef.current, {
        type: 'bar',
        data: {
          labels: ['Eléctrico', 'Alturas', 'Confinados'],
          datasets: [
            {
              data: [kpiStats.el, kpiStats.al, kpiStats.cf],
              backgroundColor: ['#f59e0b', '#10b981', '#06b6d4'],
              borderRadius: 8,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: textColor }, grid: { color: gridColor } },
            y: {
              beginAtZero: true,
              ticks: { precision: 0, color: textColor },
              grid: { color: gridColor },
            },
          },
        },
      });
    }

    if (aptCanvasRef.current) {
      if (aptChartRef.current) aptChartRef.current.destroy();
      let aptCount = 0;
      let restCount = 0;
      let noAptoCount = 0;
      records.forEach((r) => {
        if (r.aptitude === 'APTO') aptCount++;
        else if (r.aptitude === 'APTO CON RESTRICCIONES') restCount++;
        else noAptoCount++;
      });

      aptChartRef.current = new Chart(aptCanvasRef.current, {
        type: 'doughnut',
        data: {
          labels: ['Apto', 'Con Restricciones', 'No Apto / Temp.'],
          datasets: [
            {
              data: [aptCount, restCount, noAptoCount],
              backgroundColor: ['#10b981', '#f59e0b', '#e11d48'],
              borderWidth: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { color: textColor } },
          },
        },
      });
    }

    return () => {
      if (risksChartRef.current) {
        risksChartRef.current.destroy();
        risksChartRef.current = null;
      }
      if (aptChartRef.current) {
        aptChartRef.current.destroy();
        aptChartRef.current = null;
      }
    };
  }, [showAnalyticsTab, records, isDark, kpiStats.el, kpiStats.al, kpiStats.cf]);

  const [risks, setRisks] = useState<RiskType[]>(
    initialCert?.risks || ['electrico']
  );
  const [companyName, setCompanyName] = useState(
    initialCert?.companyName || 'PECKSAMBIENTE S.A.'
  );
  const [regNumber, setRegNumber] = useState(
    initialCert?.regNumber || nextRegNumber
  );
  const [issueDate, setIssueDate] = useState(
    initialCert?.issueDate || todayStr
  );
  const [validityType, setValidityType] = useState(
    initialCert?.validityType || '12'
  );
  const [expiryDate, setExpiryDate] = useState(
    initialCert?.expiryDate || computeExpiry(todayStr, '12')
  );

  const [workerName, setWorkerName] = useState(
    initialCert?.workerName || prefillWorker?.workerName || ''
  );
  const [workerId, setWorkerId] = useState(
    initialCert?.workerId || prefillWorker?.workerId || ''
  );
  const [workerAge, setWorkerAge] = useState(
    initialCert?.workerAge ||
      calculateAgeFromBirthDate(prefillWorker?.birthDate) ||
      prefillWorker?.workerAge ||
      ''
  );
  const [workerRole, setWorkerRole] = useState(
    initialCert?.workerRole || prefillWorker?.workerRole || ''
  );
  const [projectArea, setProjectArea] = useState(
    initialCert?.projectArea || 'Puerto Francisco de Orellana (El Coca)'
  );
  const [riskSpec, setRiskSpec] = useState(initialCert?.riskSpec || '');
  const [workerMedications, setWorkerMedications] = useState(
    initialCert?.workerMedications || prefillWorker?.workerMedications || ''
  );
  const [activityToPerform, setActivityToPerform] = useState(
    initialCert?.activityToPerform || ''
  );
  const [showAutocomplete, setShowAutocomplete] = useState(false);

  // Vital signs
  const [vSys, setVSys] = useState(initialCert?.vitals?.sys || '118');
  const [vDia, setVDia] = useState(initialCert?.vitals?.dia || '76');
  const [vHr, setVHr] = useState(initialCert?.vitals?.hr || '72');
  const [vRpm, setVRpm] = useState(initialCert?.vitals?.rpm || '16');
  const [vSpo2, setVSpo2] = useState(initialCert?.vitals?.spo2 || '98');
  const [vGlu, setVGlu] = useState(initialCert?.vitals?.glu || '');
  const [vWeight, setVWeight] = useState(initialCert?.vitals?.weight || '');
  const [vHeight, setVHeight] = useState(initialCert?.vitals?.height || '');

  // Protocol items & checks
  const [activeProtocolItems, setActiveProtocolItems] = useState<ProtocolTemplates>(() => {
    if (initialCert?.customProtocols) {
      return {
        electrico:
          initialCert.customProtocols.electrico?.med.map((m) => m.label) ||
          protocolTemplates.electrico,
        alturas:
          initialCert.customProtocols.alturas?.med.map((m) => m.label) ||
          protocolTemplates.alturas,
        confinados:
          initialCert.customProtocols.confinados?.med.map((m) => m.label) ||
          protocolTemplates.confinados,
      };
    }
    return protocolTemplates;
  });

  const [checks, setChecks] = useState<Record<string, string>>(
    initialCert?.checks || {}
  );
  const [newItemInputs, setNewItemInputs] = useState<Record<RiskType, string>>({
    electrico: '',
    alturas: '',
    confinados: '',
  });

  // Vestibular
  const [includeVestibular, setIncludeVestibular] = useState<boolean>(() =>
    initialCert ? Boolean(initialCert.vestibular) : true
  );
  const [romberg, setRomberg] = useState(
    initialCert?.vestibular?.romberg || 'APTO (Negativo / Normal)'
  );
  const [unterberger, setUnterberger] = useState(
    initialCert?.vestibular?.unterberger || 'APTO (Negativo < 45°)'
  );
  const [vestAngle, setVestAngle] = useState(
    initialCert?.vestibular?.angle || '12'
  );
  const [fieldHistory, setFieldHistory] = useState<Record<string, string[]>>(() =>
    loadFieldHistory()
  );

  const suggestionsByField = useMemo(() => {
    const evalKey = (rk: RiskType) => `cert.eval.${rk}`;
    const evalsFromCerts = (rk: RiskType) =>
      records.flatMap((r) => r.customProtocols?.[rk]?.med.map((m) => m.label) || []);

    return {
      companyName: mergeUniquePhrases(
        fieldHistory['cert.companyName'] || [],
        records.map((r) => r.companyName),
        ['PECKSAMBIENTE S.A.']
      ),
      workerRole: mergeUniquePhrases(
        fieldHistory['cert.workerRole'] || [],
        fieldHistory['morb.cargo'] || [],
        fieldHistory['workers.role'] || [],
        records.map((r) => r.workerRole),
        workers.map((w) => w.workerRole)
      ),
      projectArea: mergeUniquePhrases(
        fieldHistory['cert.projectArea'] || [],
        records.map((r) => r.projectArea),
        ['Puerto Francisco de Orellana (El Coca)']
      ),
      riskSpec: mergeUniquePhrases(
        fieldHistory['cert.riskSpec'] || [],
        records.map((r) => r.riskSpec)
      ),
      workerMedications: mergeUniquePhrases(
        fieldHistory['cert.workerMedications'] || [],
        fieldHistory['morb.medicacion'] || [],
        records.map((r) => r.workerMedications),
        workers.map((w) => w.workerMedications)
      ),
      activityToPerform: mergeUniquePhrases(
        fieldHistory['cert.activityToPerform'] || [],
        records.map((r) => r.activityToPerform)
      ),
      medicalNotes: mergeUniquePhrases(
        fieldHistory['cert.medicalNotes'] || [],
        records.map((r) => r.medicalNotes)
      ),
      ssoOfficer: mergeUniquePhrases(
        fieldHistory['cert.ssoOfficer'] || [],
        records.map((r) => r.ssoOfficer)
      ),
      doctorName: mergeUniquePhrases(
        fieldHistory['cert.doctorName'] || [],
        records.map((r) => r.doctorName)
      ),
      evalElectrico: mergeUniquePhrases(
        fieldHistory[evalKey('electrico')] || [],
        evalsFromCerts('electrico'),
        protocolTemplates.electrico,
        BASE_PROTOCOLS.electrico.med
      ),
      evalAlturas: mergeUniquePhrases(
        fieldHistory[evalKey('alturas')] || [],
        evalsFromCerts('alturas'),
        protocolTemplates.alturas,
        BASE_PROTOCOLS.alturas.med
      ),
      evalConfinados: mergeUniquePhrases(
        fieldHistory[evalKey('confinados')] || [],
        evalsFromCerts('confinados'),
        protocolTemplates.confinados,
        BASE_PROTOCOLS.confinados.med
      ),
    };
  }, [fieldHistory, records, workers, protocolTemplates]);

  const handleRemoveSavedPhrase = (key: string, phrase: string) => {
    setFieldHistory(removeFieldPhrase(key, phrase));
  };

  // Aptitude & signatures
  const [aptitude, setAptitude] = useState<AptitudeStatus>(
    initialCert?.aptitude || 'APTO'
  );
  const [medicalNotes, setMedicalNotes] = useState(
    initialCert?.medicalNotes || ''
  );
  const [ssoOfficer, setSsoOfficer] = useState(
    initialCert?.ssoOfficer ||
      (currentUser.role === 'sso'
        ? currentUser.fullName
        : 'Lic. Jeferson Alexander Catota Proaño')
  );
  const [doctorName, setDoctorName] = useState(
    initialCert?.doctorName ||
      (currentUser.role === 'medico'
        ? currentUser.fullName
        : 'Dr. Andres Rivero')
  );
  const [includeSsoInPdf, setIncludeSsoInPdf] = useState(
    Boolean(initialCert?.includeSsoInPdf || initialCert?.sigSso)
  );
  const [includeDoctorInPdf, setIncludeDoctorInPdf] = useState(
    Boolean(initialCert?.includeDoctorInPdf || initialCert?.sigDoctor)
  );

  const ssoSigRef = useRef<SignaturePadHandle | null>(null);
  const doctorSigRef = useRef<SignaturePadHandle | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!initialCert) {
      setActiveProtocolItems(protocolTemplates);
    }
  }, [protocolTemplates, initialCert]);

  useEffect(() => {
    if (prefillWorker && !initialCert) {
      setWorkerName(prefillWorker.workerName);
      setWorkerId(prefillWorker.workerId);
      setWorkerAge(
        calculateAgeFromBirthDate(prefillWorker.birthDate) ||
          prefillWorker.workerAge
      );
      setWorkerRole(prefillWorker.workerRole);
      if (prefillWorker.workerMedications) {
        setWorkerMedications(prefillWorker.workerMedications);
      }
    }
  }, [prefillWorker, initialCert]);

  const imcValue = (() => {
    const w = parseFloat(vWeight);
    const h = parseFloat(vHeight) / 100;
    if (w > 0 && h > 0) return (w / (h * h)).toFixed(1);
    return '';
  })();

  const toggleRisk = (rk: RiskType) => {
    setRisks((prev) =>
      prev.includes(rk) ? prev.filter((item) => item !== rk) : [...prev, rk]
    );
  };

  const handleIssueDateChange = (val: string) => {
    setIssueDate(val);
    setExpiryDate(computeExpiry(val, validityType));
  };

  const handleValidityChange = (val: string) => {
    setValidityType(val);
    setExpiryDate(computeExpiry(issueDate, val));
  };

  const handleAddMedicalItem = async (rk: RiskType) => {
    const label = newItemInputs[rk].trim();
    if (!label) return;
    const updatedActiveList = activeProtocolItems[rk].includes(label)
      ? activeProtocolItems[rk]
      : [...activeProtocolItems[rk], label];
    const updatedTemplateList = protocolTemplates[rk].includes(label)
      ? protocolTemplates[rk]
      : [...protocolTemplates[rk], label];

    const updatedActive: ProtocolTemplates = {
      ...activeProtocolItems,
      [rk]: updatedActiveList,
    };
    const updatedTemplates: ProtocolTemplates = {
      ...protocolTemplates,
      [rk]: updatedTemplateList,
    };

    setActiveProtocolItems(updatedActive);
    setChecks((prev) => ({ ...prev, [`${rk}__med__${label}`]: 'APTO' }));
    setNewItemInputs((prev) => ({ ...prev, [rk]: '' }));
    setFieldHistory(recordFieldPhrase(`cert.eval.${rk}`, label));
    await onSaveTemplates(updatedTemplates);
    onNotify(
      `Evaluación "${label}" agregada y guardada para futuros certificados.`,
      'success'
    );
  };

  const handleRemoveMedicalItem = async (rk: RiskType, idx: number) => {
    const removedLabel = activeProtocolItems[rk][idx];
    const updatedActiveList = activeProtocolItems[rk].filter((_, i) => i !== idx);
    const updatedTemplateList = protocolTemplates[rk].filter(
      (item) => item !== removedLabel
    );

    const updatedActive: ProtocolTemplates = {
      ...activeProtocolItems,
      [rk]: updatedActiveList,
    };
    const updatedTemplates: ProtocolTemplates = {
      ...protocolTemplates,
      [rk]: updatedTemplateList,
    };

    setActiveProtocolItems(updatedActive);
    await onSaveTemplates(updatedTemplates);
    onNotify(
      `Evaluación "${removedLabel}" quitada y lista actualizada.`,
      'info'
    );
  };

  const handleMarkAllApto = () => {
    const nextChecks: Record<string, string> = { ...checks };
    risks.forEach((rk) => {
      activeProtocolItems[rk].forEach((label) => {
        nextChecks[`${rk}__med__${label}`] = 'APTO';
      });
    });
    setChecks(nextChecks);
    setRomberg('APTO (Negativo / Normal)');
    setUnterberger('APTO (Negativo < 45°)');
    onNotify('Todas las evaluaciones médicas marcadas como APTO.', 'success');
  };

  const matchedWorkers = (() => {
    const q = workerName.trim().toLowerCase();
    if (!q) return [];
    return workers
      .filter(
        (w) =>
          (w.workerName || '').toLowerCase().includes(q) ||
          (w.workerId || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  })();

  const handleSelectWorker = (w: WorkerProfile) => {
    setWorkerName(w.workerName);
    setWorkerId(w.workerId);
    setWorkerAge(calculateAgeFromBirthDate(w.birthDate) || w.workerAge);
    setWorkerRole(w.workerRole);
    if (w.workerMedications) setWorkerMedications(w.workerMedications);
    setShowAutocomplete(false);
    onNotify(`Datos cargados: ${w.workerName}`, 'info');
  };

  const handleSubmit = async (downloadPdf: boolean) => {
    if (risks.length === 0) {
      onNotify('Selecciona al menos un trabajo de alto riesgo.', 'error');
      return;
    }
    if (
      !workerName.trim() ||
      !workerId.trim() ||
      !workerAge.trim() ||
      !workerRole.trim() ||
      !activityToPerform.trim()
    ) {
      setOpenSections((prev) => ({ ...prev, trabajador: true }));
      onNotify(
        'Completa Apellidos/Nombres, Cédula, Edad, Cargo y Actividad a Realizar.',
        'error'
      );
      return;
    }

    const nextActiveItems: ProtocolTemplates = { ...activeProtocolItems };
    const nextTemplates: ProtocolTemplates = { ...protocolTemplates };
    let templatesChanged = false;

    risks.forEach((rk) => {
      const pendingLabel = newItemInputs[rk].trim();
      if (pendingLabel) {
        if (!nextActiveItems[rk].includes(pendingLabel)) {
          nextActiveItems[rk] = [...nextActiveItems[rk], pendingLabel];
        }
        if (!nextTemplates[rk].includes(pendingLabel)) {
          nextTemplates[rk] = [...nextTemplates[rk], pendingLabel];
          templatesChanged = true;
        }
      }
    });

    if (templatesChanged) {
      setActiveProtocolItems(nextActiveItems);
      setNewItemInputs({ electrico: '', alturas: '', confinados: '' });
      await onSaveTemplates(nextTemplates);
    }

    const customProtocols: CertificateRecord['customProtocols'] = {};
    const finalChecks: Record<string, string> = {};

    risks.forEach((rk) => {
      const items = nextActiveItems[rk] || [];
      customProtocols[rk] = {
        med: items.map((label) => {
          const key = `${rk}__med__${label}`;
          const result = checks[key] || 'APTO';
          finalChecks[key] = result;
          return { label, result };
        }),
      };
    });

    const sigSsoData = ssoSigRef.current?.getDataUrl() || initialCert?.sigSso || null;
    const sigDocData =
      doctorSigRef.current?.getDataUrl() || initialCert?.sigDoctor || null;

    const cert: CertificateRecord = {
      id: initialCert?.id || `CERT-${Date.now()}`,
      companyName: companyName.trim() || 'PECKSAMBIENTE S.A.',
      regNumber: regNumber.trim() || nextRegNumber,
      issueDate,
      expiryDate,
      validityType,
      projectArea: projectArea.trim(),
      riskSpec: riskSpec.trim(),
      workerMedications: workerMedications.trim() || 'Ninguno',
      activityToPerform: activityToPerform.trim(),
      workerName: workerName.trim(),
      workerId: workerId.trim(),
      workerAge: workerAge.trim(),
      workerRole: workerRole.trim(),
      risks,
      vitals: {
        sys: vSys,
        dia: vDia,
        hr: vHr,
        rpm: vRpm,
        spo2: vSpo2,
        glu: vGlu.trim(),
        weight: vWeight.trim(),
        height: vHeight.trim(),
        imc: imcValue,
      },
      vestibular:
        includeVestibular && risks.includes('alturas')
          ? { romberg, unterberger, angle: vestAngle }
          : null,
      checks: finalChecks,
      customProtocols,
      aptitude,
      medicalNotes: medicalNotes.trim(),
      ssoOfficer: ssoOfficer.trim(),
      doctorName: doctorName.trim() || 'Dr. Andres Rivero',
      sigSso: sigSsoData,
      sigDoctor: sigDocData,
      includeSsoInPdf: Boolean(includeSsoInPdf || sigSsoData),
      includeDoctorInPdf: Boolean(includeDoctorInPdf || sigDocData),
      createdBy: `${currentUser.fullName} (${currentUser.username})`,
      updatedAt: new Date().toISOString(),
    };

    const phraseEntries = [
      { key: 'cert.companyName', value: cert.companyName },
      { key: 'cert.workerRole', value: cert.workerRole },
      { key: 'cert.projectArea', value: cert.projectArea },
      { key: 'cert.riskSpec', value: cert.riskSpec },
      { key: 'cert.workerMedications', value: workerMedications },
      { key: 'cert.activityToPerform', value: cert.activityToPerform },
      { key: 'cert.medicalNotes', value: cert.medicalNotes },
      { key: 'cert.ssoOfficer', value: cert.ssoOfficer },
      { key: 'cert.doctorName', value: cert.doctorName },
    ];
    risks.forEach((rk) => {
      (nextActiveItems[rk] || []).forEach((label) => {
        phraseEntries.push({ key: `cert.eval.${rk}`, value: label });
      });
    });
    setFieldHistory(recordFieldPhrases(phraseEntries));

    setSaving(true);
    try {
      await onSaveCertificate(cert, downloadPdf);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total Evaluaciones
          </span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-navy-900 dark:text-white tabular-nums">
              {records.length}
            </span>
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              Sincronizado
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {kpiStats.el} Eléctrico · {kpiStats.al} Alturas · {kpiStats.cf} Confinados
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Aptos Vigentes
          </span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {kpiStats.aptos}
            </span>
            <span className="text-sm font-bold text-emerald-600 dark:text-emerald-300 tabular-nums">
              ({kpiStats.aptosPct}%)
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            Habilitados sin restricción y vigentes
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-rose-700 dark:text-rose-400">
            Restricciones / No Aptos
          </span>
          <div className="mt-2">
            <span className="text-3xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
              {kpiStats.rest + kpiStats.noApto}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {kpiStats.rest} con restricciones · {kpiStats.noApto} no aptos
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
            Por Vencer (≤ 30 días)
          </span>
          <div className="mt-2">
            <span className="text-3xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
              {kpiStats.expiring + kpiStats.expired}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {kpiStats.expiring} próximos a vencer · {kpiStats.expired} vencidos
          </p>
        </div>
      </div>

      {/* Collapsible Charts & Recent Certificates Panel */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAnalyticsTab((prev) => !prev)}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800/70 flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                Estadísticas y Últimos Certificados Registrados
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Distribución por riesgo, estado de aptitud médica y últimos certificados emitidos
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold tabular-nums">
              {records.length} registro(s)
            </span>
            {showAnalyticsTab ? (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            )}
          </div>
        </button>

        {showAnalyticsTab && (
          <div className="px-5 pb-5 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/80">
                <h4 className="text-sm font-bold text-navy-900 dark:text-white mb-3">
                  Distribución por Tipo de Trabajo de Alto Riesgo
                </h4>
                <div className="h-56">
                  <canvas ref={risksCanvasRef} />
                </div>
              </div>

              <div className="bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/80">
                <h4 className="text-sm font-bold text-navy-900 dark:text-white mb-3">
                  Estado de Aptitud Médica Ocupacional
                </h4>
                <div className="h-56">
                  <canvas ref={aptCanvasRef} />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h4 className="text-sm font-bold text-navy-900 dark:text-white">
                  Últimos Certificados Registrados
                </h4>
                <button
                  type="button"
                  onClick={onViewAllRecords}
                  className="text-xs font-bold text-navy-900 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Ver todos →
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 text-xs">
                      <th className="py-2.5 px-4 font-bold">Registro</th>
                      <th className="py-2.5 px-4 font-bold">Trabajador / Actividad</th>
                      <th className="py-2.5 px-4 font-bold">Riesgos</th>
                      <th className="py-2.5 px-4 font-bold">Aptitud</th>
                      <th className="py-2.5 px-4 font-bold">Vigencia</th>
                      <th className="py-2.5 px-4 font-bold text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {records.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-6 text-center text-xs text-slate-500 dark:text-slate-400"
                        >
                          Sin evaluaciones aún. Completa el formulario inferior para emitir tu primer certificado.
                        </td>
                      </tr>
                    ) : (
                      records.slice(0, 5).map((r) => (
                        <tr
                          key={r.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                        >
                          <td className="py-2.5 px-4 font-mono text-xs font-bold text-navy-900 dark:text-emerald-300 tabular-nums whitespace-nowrap">
                            {r.regNumber}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {r.workerName}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {r.activityToPerform || r.workerRole}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-xs font-semibold">
                            {(r.risks || [])
                              .map((x) => BASE_PROTOCOLS[x]?.shortLabel || x)
                              .join(' · ')}
                          </td>
                          <td className="py-2.5 px-4 text-xs font-extrabold">{r.aptitude}</td>
                          <td className="py-2.5 px-4">
                            <ValidityBadge expiryDate={r.expiryDate} />
                          </td>
                          <td className="py-2.5 px-4 text-right space-x-1 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenPreview(r)}
                              className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                              title="Vista previa"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDownloadPdf(r)}
                              className="p-1.5 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-700 dark:text-emerald-400 cursor-pointer"
                              title="Descargar PDF A4"
                            >
                              <FileDown className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-6">
        {/* Paso 1: Selección de Riesgos (Fija) */}
        <div className="bg-navy-900 text-white rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm sm:text-base font-extrabold">
              1. Seleccione Trabajos de Alto Riesgo
            </h2>
            <span className="text-xs font-bold text-emerald-300 tabular-nums">
              {risks.length} seleccionado(s)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(
              [
                {
                  key: 'electrico' as RiskType,
                  title: 'Riesgo Eléctrico',
                  desc: 'EKG, Ishihara, Neurológico, Audiometría y Fatiga KSS',
                  activeBorder: 'border-amber-400 bg-amber-500/15',
                },
                {
                  key: 'alturas' as RiskType,
                  title: 'Trabajo en Alturas (≥ 1.80 m)',
                  desc: 'Romberg, Unterberger/Fukuda, Estereopsis y Osteomuscular',
                  activeBorder: 'border-emerald-400 bg-emerald-500/15',
                },
                {
                  key: 'confinados' as RiskType,
                  title: 'Espacios Confinados',
                  desc: 'Espirometría, Tolerancia Cardiovascular y Claustrofobia',
                  activeBorder: 'border-cyan-400 bg-cyan-500/15',
                },
              ] as const
            ).map((item) => {
              const active = risks.includes(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleRisk(item.key)}
                  className={`text-left p-3.5 rounded-xl border-2 transition cursor-pointer ${
                    active
                      ? item.activeBorder
                      : 'border-white/15 bg-white/5 hover:border-white/30'
                  }`}
                >
                  <span className="font-bold text-sm block">{item.title}</span>
                  <span className="text-xs text-slate-300">{item.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Paso 2: Datos del Trabajador (Desplegable) */}
        <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('trabajador')}
            className="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/80 transition cursor-pointer"
          >
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-navy-900 dark:text-white">
                2. Identificación del Trabajador y Evaluación
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {workerName.trim()
                  ? `${workerName} · ${regNumber}`
                  : `Autocompletado conectado al directorio (${workers.length} trabajadores)`}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden sm:inline text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {regNumber}
              </span>
              {openSections.trabajador ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </div>
          </button>

          {openSections.trabajador && (
            <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-200/80 dark:border-slate-700/80 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Empresa *
            </label>
            <AutocompleteInput
              type="text"
              value={companyName}
              onValueChange={setCompanyName}
              suggestions={suggestionsByField.companyName}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.companyName', phrase)
              }
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-navy-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              N.º Registro *
            </label>
            <input
              type="text"
              value={regNumber}
              onChange={(e) => setRegNumber(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 rounded-xl font-mono font-bold text-navy-900 dark:text-emerald-200 tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Fecha Emisión *
            </label>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => handleIssueDateChange(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Vigencia *
            </label>
            <select
              value={validityType}
              onChange={(e) => handleValidityChange(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-semibold"
            >
              <option value="1_day">1 Día (Permiso Diario / Puntual)</option>
              <option value="12">12 Meses (Estándar Anual)</option>
              <option value="6">6 Meses (Control Alto Riesgo)</option>
              <option value="3">3 Meses (Seguimiento Clínico)</option>
            </select>
          </div>

          {/* Apellidos y Nombres con Autocompletado */}
          <div className="sm:col-span-2 relative">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Apellidos y Nombres del Trabajador *
            </label>
            <input
              type="text"
              autoComplete="off"
              value={workerName}
              onChange={(e) => {
                setWorkerName(e.target.value);
                setShowAutocomplete(true);
              }}
              onFocus={() => setShowAutocomplete(true)}
              onBlur={() => setTimeout(() => setShowAutocomplete(false), 180)}
              placeholder="Escribe apellidos o nombres para buscar o registrar..."
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
            {showAutocomplete && matchedWorkers.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-xl max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {matchedWorkers.map((w) => (
                  <button
                    key={w.workerId}
                    type="button"
                    onMouseDown={() => handleSelectWorker(w)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50 dark:hover:bg-slate-800 transition flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        {w.workerName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        CI: {w.workerId} ·{' '}
                        {calculateAgeFromBirthDate(w.birthDate) || w.workerAge}{' '}
                        años · {w.workerRole}
                        {getWorkAreaLabel(w) ? ` · ${getWorkAreaLabel(w)}` : ''}
                        {w.bloodType ? ` · Sangre: ${w.bloodType}` : ''}
                      </p>
                    </div>
                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                      Seleccionar
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Cédula de Identidad *
            </label>
            <input
              type="text"
              value={workerId}
              onChange={(e) => setWorkerId(e.target.value)}
              placeholder="Ej. 2200145896"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-mono tabular-nums"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Edad *
              </label>
              <input
                type="number"
                value={workerAge}
                onChange={(e) => setWorkerAge(e.target.value)}
                placeholder="34"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Cargo *
              </label>
              <AutocompleteInput
                type="text"
                value={workerRole}
                onValueChange={setWorkerRole}
                suggestions={suggestionsByField.workerRole}
                onRemoveSuggestion={(phrase) =>
                  handleRemoveSavedPhrase('cert.workerRole', phrase)
                }
                placeholder="Técnico"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Proyecto / Frente Operativo
            </label>
            <AutocompleteInput
              type="text"
              value={projectArea}
              onValueChange={setProjectArea}
              suggestions={suggestionsByField.projectArea}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.projectArea', phrase)
              }
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Especificación Técnica
            </label>
            <AutocompleteInput
              type="text"
              value={riskSpec}
              onValueChange={setRiskSpec}
              suggestions={suggestionsByField.riskSpec}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.riskSpec', phrase)
              }
              placeholder="Ej. 13.8 kV / Andamio 8m / Tanque API"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Fecha Vencimiento *
            </label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-navy-900 dark:text-emerald-300 tabular-nums"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Medicamentos / Tratamiento Médico Actual
            </label>
            <AutocompleteInput
              type="text"
              value={workerMedications}
              onValueChange={setWorkerMedications}
              suggestions={suggestionsByField.workerMedications}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.workerMedications', phrase)
              }
              placeholder="Ej. Ninguno / Losartán 50 mg cada 24h / Metformina 850 mg..."
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Actividad a Realizar *
            </label>
            <AutocompleteTextarea
              rows={2}
              value={activityToPerform}
              onValueChange={setActivityToPerform}
              suggestions={suggestionsByField.activityToPerform}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.activityToPerform', phrase)
              }
              placeholder="Describa detalladamente la actividad operativa a ejecutar..."
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
          </div>
              </div>
            </div>
          )}
        </div>

        {/* Paso 3: Signos Vitales (Desplegable) */}
        <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('signos')}
            className="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/80 transition cursor-pointer"
          >
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-navy-900 dark:text-white">
                3. Signos Vitales
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                PA {vSys}/{vDia} · FC {vHr} lpm · SpO₂ {vSpo2}%
                {imcValue ? ` · IMC ${imcValue} kg/m²` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden sm:inline text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                {imcValue ? `IMC: ${imcValue} kg/m²` : 'IMC: Opcional'}
              </span>
              {openSections.signos ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </div>
          </button>

          {openSections.signos && (
            <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-200/80 dark:border-slate-700/80 space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Glucemia, Peso y Talla son opcionales (solo aparecen en el PDF si ingresas un valor).
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              PA Sistólica *
            </label>
            <input
              type="number"
              value={vSys}
              onChange={(e) => setVSys(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              PA Diastólica *
            </label>
            <input
              type="number"
              value={vDia}
              onChange={(e) => setVDia(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              FC (lpm) *
            </label>
            <input
              type="number"
              value={vHr}
              onChange={(e) => setVHr(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              FR (rpm) *
            </label>
            <input
              type="number"
              min={8}
              max={60}
              value={vRpm}
              onChange={(e) => setVRpm(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              SpO₂ (%) *
            </label>
            <input
              type="number"
              value={vSpo2}
              onChange={(e) => setVSpo2(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Glucemia (Opc.)
            </label>
            <input
              type="number"
              value={vGlu}
              onChange={(e) => setVGlu(e.target.value)}
              placeholder="mg/dL"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Peso kg (Opc.)
            </label>
            <input
              type="number"
              step="0.1"
              value={vWeight}
              onChange={(e) => setVWeight(e.target.value)}
              placeholder="Ej. 72"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Talla cm (Opc.)
            </label>
            <input
              type="number"
              value={vHeight}
              onChange={(e) => setVHeight(e.target.value)}
              placeholder="Ej. 172"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
              </div>
            </div>
          )}
        </div>

        {/* Paso 4: Evaluaciones Médicas Personalizables (Desplegable) */}
        <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('evaluaciones')}
            className="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/80 transition cursor-pointer"
          >
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-navy-900 dark:text-white">
                4. Evaluaciones Médicas (Apto / No Apto)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {risks.length > 0
                  ? `${risks.map((rk) => BASE_PROTOCOLS[rk].shortLabel).join(' · ')} — protocolos personalizables`
                  : 'Seleccione al menos un trabajo de alto riesgo en el Paso 1'}
              </p>
            </div>
            {openSections.evaluaciones ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            )}
          </button>

          {openSections.evaluaciones && (
            <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-200/80 dark:border-slate-700/80 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Las evaluaciones que agregues o quites se guardan automáticamente para futuros certificados.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onRestoreDefaultTemplates}
                    className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer"
                  >
                    Restaurar Lista Base
                  </button>
                  <button
                    type="button"
                    onClick={handleMarkAllApto}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
                  >
                    Marcar Todo APTO
                  </button>
                </div>
              </div>

        {risks.length === 0 ? (
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-semibold">
            Seleccione al menos un trabajo de alto riesgo en el Paso 1.
          </div>
        ) : (
          <div className="space-y-4">
            {risks.map((rk) => {
              const proto = BASE_PROTOCOLS[rk];
              const items = activeProtocolItems[rk] || [];
              return (
                <div
                  key={rk}
                  className="border border-slate-300 dark:border-slate-700 rounded-2xl overflow-hidden bg-white dark:bg-slate-900"
                >
                  <div className="bg-navy-900 text-white px-4 py-2.5 font-bold text-xs sm:text-sm">
                    {proto.title}
                  </div>
                  <div className="p-4 space-y-3">
                    {proto.vestibular && (
                      <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-xs font-extrabold text-emerald-900 dark:text-emerald-300 block">
                            Pruebas Vestibulares Específicas (Equilibrio Estático y Dinámico)
                          </span>
                          <button
                            type="button"
                            onClick={() => setIncludeVestibular((prev) => !prev)}
                            className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition cursor-pointer"
                          >
                            {includeVestibular ? 'Quitar de este certificado' : 'Incluir pruebas vestibulares'}
                          </button>
                        </div>
                        {includeVestibular && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                                Prueba de Romberg (30s)
                              </label>
                              <select
                                value={romberg}
                                onChange={(e) => setRomberg(e.target.value)}
                                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold"
                              >
                                <option value="APTO (Negativo / Normal)">
                                  APTO (Negativo / Normal)
                                </option>
                                <option value="NO APTO (Positivo / Alterado)">
                                  NO APTO (Positivo / Alterado)
                                </option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                                Unterberger / Fukuda (50 pasos)
                              </label>
                              <select
                                value={unterberger}
                                onChange={(e) => setUnterberger(e.target.value)}
                                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold"
                              >
                                <option value="APTO (Negativo < 45°)">
                                  APTO (Negativo &lt; 45°)
                                </option>
                                <option value="NO APTO (Positivo > 45°)">
                                  NO APTO (Positivo &gt; 45°)
                                </option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                                Rotación (°)
                              </label>
                              <input
                                type="number"
                                value={vestAngle}
                                onChange={(e) => setVestAngle(e.target.value)}
                                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold tabular-nums"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <h4 className="text-xs font-extrabold text-navy-900 dark:text-emerald-400">
                          Evaluaciones Médicas (Apto / No Apto)
                        </h4>
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Guardado automático · {items.length} ítem(s)
                        </span>
                      </div>
                      <div className="divide-y divide-slate-200/70 dark:divide-slate-700/70">
                        {items.map((label, idx) => {
                          const key = `${rk}__med__${label}`;
                          const val = checks[key] || 'APTO';
                          return (
                            <div
                              key={key}
                              className="flex items-center justify-between gap-2 py-2"
                            >
                              <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200 flex-1">
                                {label}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <select
                                  value={val}
                                  onChange={(e) =>
                                    setChecks((prev) => ({
                                      ...prev,
                                      [key]: e.target.value,
                                    }))
                                  }
                                  className="px-3 py-1.5 text-xs font-extrabold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                                >
                                  <option value="APTO">APTO</option>
                                  <option value="NO APTO">NO APTO</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMedicalItem(rk, idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-xs font-semibold transition cursor-pointer"
                                  title="Quitar evaluación y guardar lista"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">Quitar</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-slate-700 flex gap-2">
                        <AutocompleteInput
                          type="text"
                          wrapperClassName="flex-1"
                          value={newItemInputs[rk]}
                          onValueChange={(nextVal) =>
                            setNewItemInputs((prev) => ({
                              ...prev,
                              [rk]: nextVal,
                            }))
                          }
                          suggestions={
                            rk === 'electrico'
                              ? suggestionsByField.evalElectrico
                              : rk === 'alturas'
                              ? suggestionsByField.evalAlturas
                              : suggestionsByField.evalConfinados
                          }
                          onRemoveSuggestion={(phrase) =>
                            handleRemoveSavedPhrase(`cert.eval.${rk}`, phrase)
                          }
                          onEnterWhenClosed={() => {
                            void handleAddMedicalItem(rk);
                          }}
                          placeholder="Agregar nueva evaluación médica (se guardará para futuros certificados)..."
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddMedicalItem(rk)}
                          className="px-3.5 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold shrink-0 cursor-pointer"
                        >
                          + Agregar y Guardar
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
              </div>
            )}
            </div>
          )}
        </div>

        {/* Paso 5: Concepto de Aptitud y Firmas (Desplegable, mantiene canvas montado) */}
        <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('aptitud')}
            className="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/80 transition cursor-pointer"
          >
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-navy-900 dark:text-white">
                5. Concepto de Aptitud Médica y Firmas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Dictamen actual: {aptitude} · {doctorName}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                {aptitude}
              </span>
              {openSections.aptitud ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </div>
          </button>

          <div
            className={
              openSections.aptitud
                ? 'px-4 sm:px-5 pb-5 pt-3 border-t border-slate-200/80 dark:border-slate-700/80 space-y-4'
                : 'hidden'
            }
          >

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(
            [
              {
                val: 'APTO' as AptitudeStatus,
                label: 'APTO (Sin Restricciones)',
                activeCls:
                  'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400',
              },
              {
                val: 'APTO CON RESTRICCIONES' as AptitudeStatus,
                label: 'APTO CON RESTRICCIONES',
                activeCls:
                  'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400',
              },
              {
                val: 'NO APTO TEMPORALMENTE' as AptitudeStatus,
                label: 'NO APTO TEMPORALMENTE',
                activeCls:
                  'border-orange-500 bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-400',
              },
              {
                val: 'NO APTO' as AptitudeStatus,
                label: 'NO APTO',
                activeCls:
                  'border-rose-600 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400',
              },
            ] as const
          ).map((opt) => (
            <button
              key={opt.val}
              type="button"
              onClick={() => setAptitude(opt.val)}
              className={`p-3 rounded-xl border-2 text-left font-bold text-xs transition cursor-pointer ${
                aptitude === opt.val
                  ? opt.activeCls
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Recomendaciones / Restricciones Médicas
          </label>
          <AutocompleteTextarea
            rows={2}
            value={medicalNotes}
            onValueChange={setMedicalNotes}
            suggestions={suggestionsByField.medicalNotes}
            onRemoveSuggestion={(phrase) =>
              handleRemoveSavedPhrase('cert.medicalNotes', phrase)
            }
            placeholder="Ej. Uso obligatorio de lentes correctores sujetos, hidratación adecuada, control médico periódico..."
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400">
                Evaluador SSO / Atención Prehospitalaria
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeSsoInPdf}
                  onChange={(e) => setIncludeSsoInPdf(e.target.checked)}
                  className="rounded text-emerald-600"
                />
                <span>Incluir en PDF</span>
              </label>
            </div>
            <AutocompleteInput
              type="text"
              value={ssoOfficer}
              onValueChange={setSsoOfficer}
              suggestions={suggestionsByField.ssoOfficer}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.ssoOfficer', phrase)
              }
              className="w-full px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-medium"
            />
            <div className="flex justify-between items-center pt-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Firma digital SSO:
              </span>
              <button
                type="button"
                onClick={() => {
                  ssoSigRef.current?.clear();
                  setIncludeSsoInPdf(false);
                }}
                className="text-xs text-rose-600 dark:text-rose-400 font-semibold cursor-pointer"
              >
                Limpiar
              </button>
            </div>
            <SignaturePad
              ref={ssoSigRef}
              onDrawStart={() => setIncludeSsoInPdf(true)}
            />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-navy-900 dark:text-sky-400">
                Médico Ocupacional Aprobador
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeDoctorInPdf}
                  onChange={(e) => setIncludeDoctorInPdf(e.target.checked)}
                  className="rounded text-emerald-600"
                />
                <span>Incluir en PDF</span>
              </label>
            </div>
            <AutocompleteInput
              type="text"
              value={doctorName}
              onValueChange={setDoctorName}
              suggestions={suggestionsByField.doctorName}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.doctorName', phrase)
              }
              className="w-full px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold"
            />
            <div className="flex justify-between items-center pt-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Firma digital Médico:
              </span>
              <button
                type="button"
                onClick={() => {
                  doctorSigRef.current?.clear();
                  setIncludeDoctorInPdf(false);
                }}
                className="text-xs text-rose-600 dark:text-rose-400 font-semibold cursor-pointer"
              >
                Limpiar
              </button>
            </div>
            <SignaturePad
              ref={doctorSigRef}
              onDrawStart={() => setIncludeDoctorInPdf(true)}
            />
          </div>
            </div>
          </div>
        </div>

        {/* Botones de Guardado */}
        <div className="flex flex-col sm:flex-row justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-5 py-3 rounded-xl text-sm font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit(false)}
            className="px-5 py-3 rounded-xl text-sm font-bold bg-emerald-100 hover:bg-emerald-200 text-navy-900 border border-emerald-300 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
          >
            <CloudUpload className="w-4 h-4 text-emerald-700" />
            <span>{saving ? 'Guardando...' : 'Guardar y Sincronizar'}</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit(true)}
            className="px-6 py-3 rounded-xl text-sm font-bold bg-navy-900 hover:bg-navy-800 text-white shadow-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
          >
            <FileDown className="w-4 h-4 text-emerald-400" />
            <span>{saving ? 'Generando...' : 'Guardar y Descargar PDF A4'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
