import { useState, type FormEvent } from 'react';
import {
  CheckCircle,
  Eye,
  EyeOff,
  Mail,
  ShieldCheck,
  Trash2,
  UserCog,
  UserPlus,
} from 'lucide-react';
import { ROLE_LABELS, type UserAccount, type UserRole } from '../types/sso';
import { EditableText } from './EditableText';

interface UsersManagementViewProps {
  users: UserAccount[];
  currentUserUid: string;
  onRegisterUser: (payload: {
    fullName: string;
    email: string;
    password: string;
    role: UserRole;
    existingUid?: string;
  }) => Promise<boolean>;
  onOpenEditUser: (user: UserAccount) => void;
  onSendPasswordReset: (email: string) => Promise<void>;
  onDeleteUser: (docId: string, label: string) => Promise<void>;
}

export function UsersManagementView({
  users,
  currentUserUid,
  onRegisterUser,
  onOpenEditUser,
  onSendPasswordReset,
  onDeleteUser,
}: UsersManagementViewProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [existingUid, setExistingUid] = useState('');
  const [linkByUid, setLinkByUid] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('sso');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const ok = await onRegisterUser({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        role,
        existingUid: linkByUid ? existingUid.trim() : undefined,
      });
      if (ok) {
        setFullName('');
        setEmail('');
        setPassword('');
        setExistingUid('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
        <h2 className="text-base sm:text-lg font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
          <UserPlus className="w-5 h-5 text-emerald-600" />
          <EditableText
            id="users.title"
            defaultText="Registro y Administración de Usuarios (Firebase Auth)"
            as="span"
          />
        </h2>
        <EditableText
          id="users.subtitle"
          defaultText="Crea cuentas cifradas en Firebase Authentication con rol específico. Las contraseñas nunca se almacenan en texto visible."
          as="p"
          className="text-xs text-slate-500 dark:text-slate-400 mt-1"
        />
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-700"
      >
        <div className="lg:col-span-2">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Nombre Completo del Profesional *
          </label>
          <input
            type="text"
            required
            minLength={2}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Ej. Dr. Andres Rivero"
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Correo (Login) *
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="andres@empresa.com"
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
          />
        </div>

        {linkByUid ? (
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              UID de Firebase Auth *
            </label>
            <input
              type="text"
              required
              minLength={10}
              value={existingUid}
              onChange={(e) => setExistingUid(e.target.value)}
              placeholder="Ej. aBcDeFgHiJkLmNoP..."
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
          </div>
        ) : (
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Contraseña Inicial (mín. 6) *
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mín. 6 caracteres"
                className="w-full pl-3 pr-9 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Mostrar u ocultar contraseña"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Perfil / Rol *
          </label>
          <select
            required
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-semibold"
          >
            <option value="sso">Evaluador SSO (Crear/PDF)</option>
            <option value="medico">Médico Ocupacional (Aprobar)</option>
            <option value="supervisor">Supervisor (Solo Consulta)</option>
            <option value="admin">Administrador General</option>
          </select>
        </div>

        <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setLinkByUid((prev) => !prev)}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            {linkByUid
              ? '← Volver a registro normal con contraseña'
              : '¿La cuenta ya existe en Firebase Auth? Vincular por UID'}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer"
          >
            <CheckCircle className="w-4 h-4" />
            <span>
              {submitting
                ? 'Guardando en Firebase...'
                : linkByUid
                  ? 'Vincular Usuario por UID'
                  : 'Registrar Usuario'}
            </span>
          </button>
        </div>
      </form>

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 text-xs">
              <th className="py-3 px-4 font-bold">Nombre Completo</th>
              <th className="py-3 px-4 font-bold">Correo / Acceso</th>
              <th className="py-3 px-4 font-bold">Rol / Permisos</th>
              <th className="py-3 px-4 font-bold">Seguridad</th>
              <th className="py-3 px-4 font-bold text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {users.map((u) => {
              const docId = u.id || u.uid || u.username;
              const isOwnAccount =
                docId === currentUserUid || u.uid === currentUserUid;
              return (
              <tr
                key={docId}
                className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
              >
                <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                  {u.fullName}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-navy-900 dark:text-emerald-300 font-bold">
                  {u.email || u.username}
                </td>
                <td className="py-3 px-4 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {u.roleLabel || ROLE_LABELS[u.role]}
                </td>
                <td className="py-3 px-4 text-xs">
                  {u.uid && (!u.id || u.id === u.uid) ? (
                    <span
                      className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold"
                      title={`UID: ${u.uid}`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Vinculado (Firebase Auth)</span>
                    </span>
                  ) : (
                    <span
                      className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold"
                      title="El ID del documento en Firestore no coincide con el UID de Firebase Auth"
                    >
                      <span>ID sin vincular — re-vincular por UID</span>
                    </span>
                  )}
                </td>
                <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onOpenEditUser(u)}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
                    title="Editar nombre o rol"
                  >
                    <UserCog className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>
                  {u.email && (
                    <button
                      type="button"
                      onClick={() => void onSendPasswordReset(u.email)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                      title="Enviar correo para restablecer contraseña"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Restablecer clave</span>
                    </button>
                  )}
                  {isOwnAccount ? (
                    <span className="text-xs text-slate-400 ml-1">
                      Tu cuenta
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        void onDeleteUser(docId, u.email || u.username || u.fullName)
                      }
                      className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 inline-flex items-center cursor-pointer"
                      title="Eliminar usuario"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
