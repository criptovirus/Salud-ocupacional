import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, LogIn, Stethoscope, User } from 'lucide-react';

interface LoginScreenProps {
  onLogin: (username: string, password: string) => string | null;
}

export function LoginScreen({ onLogin }: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const err = onLogin(username, password);
    if (err) {
      setErrorMsg(err);
    } else {
      setErrorMsg(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-gradient-to-br from-navy-950 via-navy-900 to-slate-900 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full p-6 sm:p-8 border border-slate-200 dark:border-slate-800 space-y-6 my-auto">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-navy-900 text-emerald-400 flex items-center justify-center mx-auto shadow-sm">
            <Stethoscope className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-extrabold text-navy-900 dark:text-white leading-tight pt-1">
            Sistema Documental en SSO
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            PECKSAMBIENTE S.A. · Salud Ocupacional, Alto Riesgo y Morbilidad MD-19
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Usuario
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-username"
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ingrese su usuario"
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Contraseña
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Ingrese su contraseña"
                className="w-full pl-10 pr-10 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Mostrar u ocultar contraseña"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl px-3.5 py-2.5">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-bold shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4 text-emerald-400" />
            <span>Ingresar al Sistema Documental</span>
          </button>
        </form>
      </div>
    </div>
  );
}
