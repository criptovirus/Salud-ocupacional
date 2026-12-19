import { useState, type FormEvent } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  Stethoscope,
  User,
  UserPlus,
} from 'lucide-react';
import { EditableText } from './EditableText';
import { useProjectTitles } from '../context/ProjectTitlesContext';
import { getEffectiveLogoDataUrl } from '../utils/brandingConfig';

interface LoginScreenProps {
  isLoadingSession?: boolean;
  externalError?: string | null;
  externalInfo?: string | null;
  onSignInEmail: (email: string, password: string) => Promise<string | null>;
  onRegisterFirstAdmin: (
    fullName: string,
    email: string,
    password: string
  ) => Promise<string | null>;
  onSignInGoogle: () => Promise<string | null>;
  onResetPassword: (
    email: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function LoginScreen({
  isLoadingSession = false,
  externalError = null,
  externalInfo = null,
  onSignInEmail,
  onRegisterFirstAdmin,
  onSignInGoogle,
  onResetPassword,
}: LoginScreenProps) {
  const [mode, setMode] = useState<'login' | 'bootstrap'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const { branding } = useProjectTitles();
  const loginLogoUrl = getEffectiveLogoDataUrl(branding, false);
  const displayedError = errorMsg || externalError;
  const displayedInfo = infoMsg || externalInfo;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const err = await onSignInEmail(email, password);
        if (err) setErrorMsg(err);
      } else {
        const err = await onRegisterFirstAdmin(fullName, email, password);
        if (err) setErrorMsg(err);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const err = await onSignInGoogle();
      if (err) setErrorMsg(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg(
        'Escribe tu correo electrónico arriba para enviarte el enlace de recuperación.'
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await onResetPassword(email);
      if (res.ok) {
        setInfoMsg(
          `Se envió un enlace para restablecer tu contraseña a ${email.trim()}. Revisa tu bandeja o spam.`
        );
      } else {
        setErrorMsg(res.error || 'No se pudo enviar el correo de recuperación.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-gradient-to-br from-navy-950 via-navy-900 to-slate-900 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full p-6 sm:p-8 border border-slate-200 dark:border-slate-800 space-y-5 my-auto">
        <div className="text-center space-y-3">
          {loginLogoUrl ? (
            <div className="mx-auto max-w-[200px] h-16 px-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center shadow-sm">
              <img
                src={loginLogoUrl}
                alt={branding.companyName}
                className="max-h-12 w-auto object-contain"
              />
            </div>
          ) : (
            <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
              <span
                aria-hidden="true"
                className="login-icon-ring absolute inset-0 rounded-2xl bg-emerald-400/25 dark:bg-emerald-400/20"
              />
              <div className="login-icon-badge relative w-16 h-16 rounded-2xl bg-gradient-to-br from-navy-900 via-navy-800 to-emerald-900 text-emerald-400 flex items-center justify-center shadow-lg ring-1 ring-emerald-400/30">
                <Stethoscope className="w-8 h-8 login-stethoscope-beat" />
              </div>
            </div>
          )}
          <EditableText
            id="login.title"
            defaultText="Sistema Documental de Salud Ocupacional"
            as="h1"
            className="text-xl font-extrabold text-navy-900 dark:text-white leading-tight pt-1"
          />
          <EditableText
            id="login.subtitle"
            defaultText={branding.companyName}
            as="p"
            hideWhenEmpty
            className="text-xs font-semibold text-slate-500 dark:text-slate-400"
          />
        </div>

        {isLoadingSession ? (
          <div className="py-8 text-center space-y-2">
            <div className="w-7 h-7 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Verificando sesión segura...
            </p>
          </div>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'bootstrap' && (
                <div>
                  <label
                    htmlFor="login-fullname"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Nombre Completo del Administrador
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-fullname"
                      type="text"
                      required
                      minLength={2}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ej. Dr. Jeferson Catota"
                      className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Correo Electrónico
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="usuario@empresa.com"
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    Contraseña
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleForgotPassword()}
                      className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      ¿Olvidaste tu contraseña?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'bootstrap' ? 6 : 1}
                    autoComplete={
                      mode === 'bootstrap' ? 'new-password' : 'current-password'
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'bootstrap'
                        ? 'Mínimo 6 caracteres'
                        : 'Ingrese su contraseña'
                    }
                    className="w-full pl-10 pr-10 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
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

              {displayedError && (
                <div className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl px-3.5 py-2.5">
                  {displayedError}
                </div>
              )}

              {displayedInfo && (
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl px-3.5 py-2.5">
                  {displayedInfo}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-sm font-bold shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {mode === 'login' ? (
                  <>
                    <LogIn className="w-4 h-4 text-emerald-400" />
                    <span>
                      {submitting
                        ? 'Verificando...'
                        : 'Ingresar al Sistema Documental'}
                    </span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4 text-emerald-400" />
                    <span>
                      {submitting
                        ? 'Creando Administrador...'
                        : 'Crear Primer Administrador'}
                    </span>
                  </>
                )}
              </button>
            </form>

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
              <span className="shrink mx-3 text-[11px] font-semibold text-slate-400">
                o acceso rápido
              </span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleGoogleLogin()}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs sm:text-sm font-bold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Continuar con Google</span>
            </button>

            <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5 text-emerald-500" />
                <span>Protegido con Firebase Auth</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setInfoMsg(null);
                  setMode((prev) => (prev === 'login' ? 'bootstrap' : 'login'));
                }}
                className="font-semibold text-navy-900 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                {mode === 'login'
                  ? '¿Primera vez? Crear Admin'
                  : 'Volver a Iniciar Sesión'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
