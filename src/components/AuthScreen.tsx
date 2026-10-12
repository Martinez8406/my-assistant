import React, { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { getSupabase } from '../services/supabaseClient';

type Mode = 'login' | 'register' | 'reset' | 'new-password';

export const AuthScreen: React.FC<{ recovery?: boolean; onReady?: () => void }> = ({
  recovery = false,
  onReady,
}) => {
  const [mode, setMode] = useState<Mode>(recovery ? 'new-password' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (recovery) setMode('new-password');
  }, [recovery]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const supabase = await getSupabase();
      if (!supabase) throw new Error('Brak konfiguracji logowania');

      if (mode === 'login') {
        const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
        if (authError) throw authError;
      } else if (mode === 'register') {
        const { error: authError } = await supabase.auth.signUp({ email, password });
        if (authError) throw authError;
        setMessage('Konto utworzone. Sprawdź e-mail, jeśli wymagane jest potwierdzenie, potem zaloguj się.');
      } else if (mode === 'reset') {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/`,
        });
        if (authError) throw authError;
        setMessage('Jeśli konto istnieje, wysłaliśmy link do resetu hasła.');
      } else {
        if (password.length < 8) throw new Error('Hasło musi mieć co najmniej 8 znaków');
        if (password !== password2) throw new Error('Hasła nie są takie same');
        const { error: authError } = await supabase.auth.updateUser({ password });
        if (authError) throw authError;
        setMessage('Hasło zmienione. Możesz korzystać z asystenta.');
        onReady?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się zalogować');
    } finally {
      setBusy(false);
    }
  };

  const title =
    mode === 'register'
      ? 'Utwórz konto'
      : mode === 'reset'
        ? 'Reset hasła'
        : mode === 'new-password'
          ? 'Nowe hasło'
          : 'Logowanie';

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#fdfcfb] px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-3xl border border-[#e8e4df] bg-white p-6 shadow-sm"
      >
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8c857d]">My Assistant</p>
        <h1 className="mt-2 text-xl font-semibold text-[#1a1a1a]">{title}</h1>
        <p className="mt-1 mb-5 text-sm text-[#8c857d]">Prywatne notatki i przypomnienia tylko po zalogowaniu.</p>

        {mode !== 'new-password' && (
          <label className="mb-3 block text-sm text-[#1a1a1a]">
            E-mail
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 w-full rounded-xl border border-[#e8e4df] px-3 py-2 text-sm outline-none focus:border-[#1a1a1a]"
            />
          </label>
        )}

        {mode !== 'reset' && (
          <label className="mb-3 block text-sm text-[#1a1a1a]">
            Hasło
            <span className="relative mt-1 block">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={mode === 'register' || mode === 'new-password' ? 8 : undefined}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                className="w-full rounded-xl border border-[#e8e4df] px-3 py-2 pr-11 text-sm outline-none focus:border-[#1a1a1a]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[#8c857d] hover:text-[#1a1a1a]"
                title={showPassword ? 'Ukryj hasło' : 'Pokaż hasło'}
                aria-label={showPassword ? 'Ukryj hasło' : 'Pokaż hasło'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </span>
          </label>
        )}

        {mode === 'new-password' && (
          <label className="mb-3 block text-sm text-[#1a1a1a]">
            Powtórz hasło
            <span className="relative mt-1 block">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={password2}
                onChange={(event) => setPassword2(event.target.value)}
                autoComplete="new-password"
                className="w-full rounded-xl border border-[#e8e4df] px-3 py-2 pr-11 text-sm outline-none focus:border-[#1a1a1a]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[#8c857d] hover:text-[#1a1a1a]"
                title={showPassword ? 'Ukryj hasło' : 'Pokaż hasło'}
                aria-label={showPassword ? 'Ukryj hasło' : 'Pokaż hasło'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </span>
          </label>
        )}

        {error ? <p className="mb-3 text-sm text-red-700">{error}</p> : null}
        {message ? <p className="mb-3 text-sm text-emerald-800">{message}</p> : null}

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-full bg-[#1a1a1a] py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          {busy
            ? 'Proszę czekać…'
            : mode === 'register'
              ? 'Zarejestruj'
              : mode === 'reset'
                ? 'Wyślij link'
                : mode === 'new-password'
                  ? 'Zapisz hasło'
                  : 'Zaloguj'}
        </button>

        {mode !== 'new-password' && (
          <div className="mt-4 space-y-2 text-center text-sm">
            {mode !== 'login' && (
              <button type="button" className="text-[#b45309]" onClick={() => setMode('login')}>
                Mam już konto
              </button>
            )}
            {mode !== 'register' && (
              <button type="button" className="block w-full text-[#b45309]" onClick={() => setMode('register')}>
                Utwórz konto
              </button>
            )}
            {mode !== 'reset' && (
              <button type="button" className="block w-full text-[#8c857d]" onClick={() => setMode('reset')}>
                Nie pamiętam hasła
              </button>
            )}
          </div>
        )}
      </form>
    </div>
  );
};
