import { useState, type FormEvent } from 'react';
import { CheckCircle, Trash2, UserCog, UserPlus } from 'lucide-react';
import type { UserAccount, UserRole } from '../types/sso';

interface UsersManagementViewProps {
  users: UserAccount[];
  onRegisterUser: (user: UserAccount) => Promise<boolean>;
  onOpenEditUser: (user: UserAccount) => void;
  onDeleteUser: (username: string) => Promise<void>;
}

const ROLE_LABELS: Record<UserRole, string> = {
  sso: 'Evaluador SSO',
  medico: 'Médico Ocupacional',
  supervisor: 'Solo Consulta',
  admin: 'Administrador General',
};

export function UsersManagementView({
  users,
  onRegisterUser,
  onOpenEditUser,
  onDeleteUser,
}: UsersManagementViewProps) {
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('sso');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onRegisterUser({
      fullName: fullName.trim(),
      username: username.trim().toLowerCase(),
      password: password.trim(),
      role,
      roleLabel: ROLE_LABELS[role] || 'Usuario',
      isPrimaryAdmin: false,
    });
    if (ok) {
      setFullName('');
      setUsername('');
      setPassword('');
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
        <h2 className="text-base sm:text-lg font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
          <UserPlus className="w-5 h-5 text-emerald-600" />
          <span>Registro y Administración de Usuarios del Sistema</span>
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Crea credenciales con contraseña y rol específico para médicos, personal SSO o supervisores, y edita las claves de cualquier usuario.
        </p>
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
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Ej. Dr. Andres Rivero"
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Usuario (Login) *
          </label>
          <input
            type="text"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Ej. andres.rivero"
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Contraseña *
          </label>
          <input
            type="text"
            required
            minLength={4}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Clave de acceso"
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
          />
        </div>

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

        <div className="sm:col-span-2 lg:col-span-5 flex justify-end pt-1">
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer"
          >
            <CheckCircle className="w-4 h-4" />
            <span>Registrar Usuario</span>
          </button>
        </div>
      </form>

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 text-xs">
              <th className="py-3 px-4 font-bold">Nombre Completo</th>
              <th className="py-3 px-4 font-bold">Usuario</th>
              <th className="py-3 px-4 font-bold">Contraseña Actual</th>
              <th className="py-3 px-4 font-bold">Rol / Permisos</th>
              <th className="py-3 px-4 font-bold text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {users.map((u) => (
              <tr
                key={u.username}
                className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
              >
                <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                  {u.fullName}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-navy-900 dark:text-emerald-300 font-bold">
                  {u.username}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                  {u.password}
                </td>
                <td className="py-3 px-4 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {u.roleLabel}
                </td>
                <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onOpenEditUser(u)}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
                    title="Editar nombre o contraseña"
                  >
                    <UserCog className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>
                  {u.isPrimaryAdmin ? (
                    <span className="text-xs text-slate-400 ml-1">
                      Admin Principal
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void onDeleteUser(u.username)}
                      className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 inline-flex items-center cursor-pointer"
                      title="Eliminar usuario"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
