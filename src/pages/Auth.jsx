import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase/supabaseCore';

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500';
const field = 'w-full rounded-xl border border-gray-500 bg-[#17171a] px-4 py-3 text-white placeholder:text-zinc-400 ' + focus;
const link = 'rounded text-gray-300 underline underline-offset-4 hover:text-white ' + focus;

function Spinner() {
  return <span aria-hidden="true" className="size-4 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin" />;
}

export default function Login() {
  const [params] = useSearchParams();
  const [recovery, setRecovery] = useState(() =>
    params.get('type') === 'recovery' || new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'
  );
  const mode = recovery ? 'recovery' : params.get('mode');
  const forgot = mode === 'forgot';
  const signup = mode === 'signup';

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  return <AuthForm key={mode || 'signin'} forgot={forgot} signup={signup} recovery={recovery} />;
}

function AuthForm({ forgot, signup, recovery }) {
  const [email, setEmail] = useState('');
  const [emailMismatch, setEmailMismatch] = useState(false);
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [touched, setTouched] = useState({});
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const emailError = recovery ? '' : !email.trim() ? 'Enter your email address.' :
    emailMismatch ? 'Enter a valid email address.' : '';
  const passwordError = forgot ? '' : !password ? 'Enter your password.' :
    (signup || recovery) && password.length < 6 ? 'Use at least 6 characters.' : '';

  async function submit(event) {
    event.preventDefault();
    if (pending || status) return;
    setTouched({ email: true, password: true });
    setError('');
    if (emailError || passwordError) {
      (emailError ? emailRef : passwordRef).current.focus();
      return;
    }

    setPending('form');
    try {
      if (recovery) {
        const result = await supabase.auth.updateUser({ password });
        if (result.error) throw result.error;
        setStatus('Password updated. Redirecting…');
        window.location.replace('/');
      } else if (forgot) {
        const result = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/Auth?type=recovery`,
        });
        if (result.error) throw result.error;
        setStatus('If an account exists for that address, check your email for a reset link.');
      } else {
        const credentials = { email: email.trim(), password };
        const result = signup ? await supabase.auth.signUp(credentials) :
          await supabase.auth.signInWithPassword(credentials);
        if (result.error) throw result.error;
        if (result.data.session) {
          setStatus('Signed in. Redirecting…');
          window.location.replace('/');
        } else {
          setStatus('Check your email for a link to confirm your account.');
        }
      }
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setPending('');
    }
  }

  async function signInWithGoogle() {
    if (pending || status) return;
    setPending('google');
    setError('');
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) throw error;
      if (!data.url) throw new Error('Google sign-in is unavailable. Please try again.');
    } catch (err) {
      setError(err.message || 'Google sign-in failed. Please try again.');
      setPending('');
    }
  }

  const showEmailError = touched.email && emailError;
  const showPasswordError = touched.password && passwordError;
  const primary = recovery ? 'Set New Password' : forgot ? 'Send Reset Link' : signup ? 'Create Account' : 'Sign In';
  const working = recovery ? 'Updating password…' : forgot ? 'Sending reset link…' : signup ? 'Creating account…' : 'Signing in…';

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#050508] px-4 py-8 text-white">
      <div className="w-full max-w-sm">
        <header className="mb-8 text-center">
          <h1 className="mb-1 text-3xl font-black">LEGION LIVE</h1>
          <p className="text-sm text-gray-400">
            {recovery ? 'Choose a new password' : forgot ? 'Reset your password' : signup ? 'Create your account' : 'Sign in to your account'}
          </p>
        </header>

        <div aria-live="polite" className="text-sm text-red-400">
          {error && <p className="mb-4">{error}</p>}
        </div>
        <div role="status" className="text-sm text-gray-300">
          {status && <p className="mb-4">{status}</p>}
        </div>

        <form noValidate onSubmit={submit} aria-busy={Boolean(pending)} className="space-y-4">
          {!recovery && (
            <div>
              <label htmlFor="auth-email" className="mb-2 block text-sm font-medium">Email address</label>
              <input id="auth-email" name="email" ref={emailRef} type="email" autoComplete="email"
                required aria-required="true" aria-invalid={Boolean(showEmailError)}
                aria-describedby={showEmailError ? 'auth-email-error' : undefined}
                value={email} onBlur={() => setTouched(current => ({ ...current, email: true }))}
                onChange={event => {
                  setEmail(event.target.value);
                  setEmailMismatch(event.target.validity.typeMismatch);
                }} className={field} />
              {showEmailError && <p id="auth-email-error" className="mt-2 text-sm text-red-400">{emailError}</p>}
            </div>
          )}
          {!forgot && (
            <div>
              <label htmlFor="auth-password" className="mb-2 block text-sm font-medium">
                {recovery ? 'New password' : 'Password'}
              </label>
              <div className="relative">
                <input id="auth-password" name="password" ref={passwordRef} type={visible ? 'text' : 'password'}
                  autoComplete={recovery || signup ? 'new-password' : 'current-password'}
                  required aria-required="true" aria-invalid={Boolean(showPasswordError)}
                  aria-describedby={showPasswordError ? 'auth-password-error' : undefined}
                  value={password} onBlur={() => setTouched(current => ({ ...current, password: true }))}
                  onChange={event => setPassword(event.target.value)} className={field + ' pr-24'} />
                <button type="button" aria-label="Show password" aria-pressed={visible} aria-controls="auth-password"
                  onClick={() => setVisible(current => !current)}
                  className={'absolute inset-y-1 right-2 rounded-lg px-3 text-sm text-gray-300 hover:text-white ' + focus}>
                  {visible ? 'Hide' : 'Show'}
                </button>
              </div>
              {showPasswordError && <p id="auth-password-error" className="mt-2 text-sm text-red-400">{passwordError}</p>}
            </div>
          )}
          <button type="submit" disabled={Boolean(pending || status)} aria-busy={pending === 'form'}
            className={'flex w-full items-center justify-center gap-3 rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-black hover:bg-amber-400 disabled:opacity-70 ' + focus}>
            {pending === 'form' && <Spinner />}
            {pending === 'form' ? working : primary}
          </button>
          {!forgot && !recovery && (
            <button type="button" onClick={signInWithGoogle} disabled={Boolean(pending || status)}
              aria-busy={pending === 'google'}
              className={'flex w-full items-center gap-3 rounded-xl border border-zinc-700 bg-[#1a1a1d] px-4 py-3 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-70 ' + focus}>
              {pending === 'google' ? <Spinner /> : <img src="/google-g.svg" width="24" height="24" alt="" />}
              {pending === 'google' ? 'Opening Google…' : 'Continue with Google'}
            </button>
          )}
        </form>

        {!recovery && (
          <div className="mt-4 space-y-3 text-center text-sm text-gray-400">
            {!forgot && !signup && <p><Link className={link} to="?mode=forgot">Forgot password?</Link></p>}
            <p>
              {!forgot && (signup ? 'Already have an account? ' : "Don't have an account? ")}
              <Link className={link} to={forgot || signup ? '/login' : '?mode=signup'}>
                {forgot ? 'Back to sign in' : signup ? 'Sign in' : 'Sign up'}
              </Link>
            </p>
          </div>
        )}

        {!recovery && (
          <p className="mt-5 text-center text-sm">
            <Link className={link} to="/">Browse as a guest</Link>
          </p>
        )}

        <nav aria-label="Legal" className="mt-6 flex justify-center gap-4 text-sm">
          <Link className={link} to="/privacy-policy">Privacy Policy</Link>
          <Link className={link} to="/terms-of-service">Terms of Service</Link>
        </nav>
      </div>
    </main>
  );
}
