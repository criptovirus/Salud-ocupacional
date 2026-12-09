import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Mail, ShieldCheck, UserCog, X } from 'lucide-react';
import type { UserAccount, UserRole } from '../types/sso';

interface PasswordModalProps {
  user: UserAccount | null;
  isSelf: boolean;
  canManageRoles: boolean;
  onClose: () => void;
  onSaveProfile: (
    uid: string,
    fullName: string,
    role: UserRole
  ) => Promise<void>;
  onChangeOwnPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSendPasswordReset: (email: string) => Promise<void>;
}

export function PasswordModal({
  user,
  isSelf,
  canManageRoles,
  onClose,
  onSaveProfile,
  onChangeOwnPassword,
  onSendPasswordReset,
}: PasswordModalProps) {
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('sso');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [passMsg, setPassMsg] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName || '');
      setRole(user.role);
      setCurrentPassword('');
      setNewPassword('');
      setPassMsg(null);
    }
  }, [user]);

  if (!user) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    setSaving(true);
    try {
      if (isSelf && newPassword.trim()) {
        if (newPassword.trim().length < 6) {
          setPassMsg('La nueva contraseña debe tener al menos 6 caracteres.');
          return;
        }
        if (!currentPassword) {
          setPassMsg('Ingresa tu contraseña actual para confirmar el cambio.');
          return;
        }
        const passRes = await onChangeOwnPassword(
          currentPassword,
          newPassword.trim()
        );
        if (!passRes.ok) {
          setPassMsg(passRes.error || 'No se pudo actualizar la contraseña.');
          return;
        }
      }
      await onSaveProfile(
        user.id || user.uid || user.username,
        fullName.trim(),
        role
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="bg-navy-900 text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserCog className="w-4 h-4 text-amber-400" />
            <h3 className="font-bold text-sm">
              {isSelf ? 'Mi Cuenta y Seguridad' : 'Editar Usuario Autorizado'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="bg-slate-50 dark:bg-slate-800 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Cuenta (correo):
            </span>
            <p className="font-mono font-bold text-navy-900 dark:text-emerald-300 text-sm mt-0.5">
              {user.email || user.username}
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Nombre Completo *
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nombre visible del usuario..."
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
          </div>

          {canManageRoles && !user.isPrimaryAdmin && (
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Rol / Permisos
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-semibold"
              >
                <option value="sso">Evaluador SSO (Crear/PDF)</option>
                <option value="medico">Médico Ocupacional (Aprobar)</option>
                <option value="supervisor">Supervisor (Solo Consulta)</option>
                <option value="admin">Administrador General</option>
              </select>
            </div>
          )}

          {isSelf ? (
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Cambiar mi contraseña (opcional)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowPasswords((prev) => !prev)}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  {showPasswords ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Ocultar</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver</span>
                    </>
                  )}
                </button>
              </div>
              <input
                type={showPasswords ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Contraseña actual (requerida si cambias clave)"
                autoComplete="current-password"
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
              />
              <input
                type={showPasswords ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nueva contraseña (mín. 6 caracteres)"
                autoComplete="new-password"
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
              />
              {passMsg && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {passMsg}
                </p>
              )}
            </div>
          ) : (
            user.email && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => void onSendPasswordReset(user.email)}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Enviar enlace por correo para cambiar contraseña</span>
                </button>
              </div>
            )
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white cursor-pointer"
            >
              {saving ? 'Guardando...' : 'Guardar Cambios'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
