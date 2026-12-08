import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { UserProfile } from '../types';
import {
  fetchAuthUserProfileDetailed,
  isSupabaseConfigured,
  signInUser,
} from '../utils/supabase';

interface AuthModalProps {
  onLogin: (user: UserProfile) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ onLogin }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const configured = isSupabaseConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!configured) {
      setError('Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en tus variables de entorno.');
      return;
    }

    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const { data, error: signInErr } = await signInUser(cleanEmail, password);
      if (signInErr || !data?.user) {
        setError('Credenciales inválidas. Verifica tu correo y contraseña.');
        return;
      }

      const metaTitle =
        typeof (data.user.user_metadata as Record<string, unknown> | undefined)?.crm_job_title ===
        'string'
          ? String((data.user.user_metadata as Record<string, unknown>).crm_job_title)
          : '';
      const { profile, error: profErr } = await fetchAuthUserProfileDetailed(
        data.user.id,
        data.user.email || cleanEmail,
        metaTitle
      );
      if (profErr) {
        setError(`Error leyendo perfil CRM: ${profErr}`);
        return;
      }
      if (!profile) {
        setError('Tu cuenta no tiene un perfil CRM activo. Solicita el alta a Dirección.');
        return;
      }
      if (!profile.active) {
        setError('Tu usuario se encuentra inactivo. Contacta a Dirección General.');
        return;
      }

      onLogin(profile);
    } catch {
      setError('Error al iniciar sesión. Intenta nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="min-h-screen flex items-center justify-center bg-slate-950 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-white p-7 sm:p-8 space-y-6">
        <div className="text-center space-y-3">
          <div className="bg-slate-950 p-4 rounded-xl inline-block">
            <img
              src="/assets/aistudio/logo-Tekno-Spazio-blanco-png_e3d30b93.png"
              alt="Tekno Spazio"
              className="w-44 mx-auto"
            />
          </div>
          <div>
            <h1 className="text-xl font-display font-bold text-slate-900">
              TeknoSpazio · CRM &amp; Cotizador
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Plataforma comercial unificada · Inicia sesión con tu cuenta corporativa
            </p>
          </div>
        </div>

        {!configured && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1">
            <p className="font-bold">Base de datos pendiente de conexión</p>
            <p>
              Define <code className="font-mono">VITE_SUPABASE_URL</code> y{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> en tus secretos de entorno para activar el acceso.
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Correo electrónico corporativo
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nombre@teknospazio.com"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-slate-500 focus:bg-white transition"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Contraseña
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-10 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-slate-500 focus:bg-white transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 rounded-md transition"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs font-semibold text-rose-700 bg-rose-50 p-3 rounded-xl border border-rose-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || !configured}
            className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 transition disabled:opacity-50"
          >
            {loading ? 'Verificando acceso...' : 'Iniciar sesión'}
          </button>
        </form>
      </div>
    </section>
  );
};
