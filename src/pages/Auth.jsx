import { useState, useEffect } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/supabase/SupabaseAuthContext';
import { supabase } from '@/lib/supabase/supabaseCore';

const initialUrl = new URL(window.location.href);
const callbackParams = new URLSearchParams(initialUrl.hash.slice(1));
const hasRecoveryCallback = callbackParams.get('type') === 'recovery';

export const isAuthRoute = pathname => /^\/(login|auth)\/*$/i.test(pathname);

export const isRecoveryRoute = ({ pathname, search }) => (
  (isAuthRoute(pathname) && new URLSearchParams(search).get('type') === 'recovery') ||
  (hasRecoveryCallback && pathname === initialUrl.pathname && search === initialUrl.search)
);

function destinationFor({ pathname, search, hash }) {
  if (!isAuthRoute(pathname)) return pathname.startsWith('//') ? '/' : `${pathname}${search}${hash}`;
  const next = new URLSearchParams(search).get('next');
  if (!next || !/^(\/(?!\/)|https?:\/\/)/i.test(next) || /[\\\s\u0000-\u001f\u007f]/.test(next)) return '/';
  try {
    const url = new URL(next, window.location.origin);
    if (url.origin === window.location.origin && !url.username && !url.password &&
      !url.pathname.startsWith('//') && !isAuthRoute(url.pathname)) {
      return `${url.pathname}${url.search}${url.hash}`;
    }
  } catch {
    return '/';
  }
  return '/';
}

export default function Login() {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, isLoadingAuth } = useAuth();
  const isRecovery = isRecoveryRoute(location);
  const destination = destinationFor(location);
  const [email, setEmail]         = useState('');
  const [password, setPassword]   = useState('');
  const [isSignUp, setIsSignUp]   = useState(false);
  const [isForgot, setIsForgot]   = useState(false);
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [confirmationPending, setConfirmationPending] = useState(false);
  const [recoveryStatus, setRecoveryStatus] = useState('checking');
  const [newPassword, setNewPassword] = useState('');
  const [resetComplete, setResetComplete] = useState(false);

  useEffect(() => {
    if (!isRecovery) return;
    let active = true;
    const checkRecovery = async () => {
      try {
        const { error: callbackError } = await supabase.auth.initialize();
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        const valid = !callbackError && !sessionError && hasRecoveryCallback && session &&
          session.access_token === callbackParams.get('access_token');
        if (active) setRecoveryStatus(valid ? 'ready' : 'invalid');
      } catch {
        if (active) setRecoveryStatus('invalid');
      }
    };
    checkRecovery();
    return () => { active = false; };
  }, [isRecovery]);

  const handleUpdatePassword = async (event) => {
    event.preventDefault();
    if (loading || recoveryStatus !== 'ready') return;
    if (!newPassword || newPassword.length < 6) { setError('Password must be at least 6 characters'); return; }
    setLoading(true); setError('');
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setResetComplete(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const callbackUrl = () => {
    const url = new URL('/login', window.location.origin);
    if (destination !== '/') url.searchParams.set('next', destination);
    return url.href;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (loading) return;
    setLoading(true); setError('');
    try {
      if (isForgot) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/login?type=recovery`,
        });
        if (error) throw error;
        setResetSent(true);
      } else if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email, password, options: { emailRedirectTo: callbackUrl() },
        });
        if (error) throw error;
        if (!data.session) setConfirmationPending(true);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error?.code === 'email_not_confirmed') setConfirmationPending(true);
        else if (error) throw error;
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: callbackUrl() },
    });
    if (error) setError(error.message);
  };

  if (!isRecovery && !isForgot && !confirmationPending && isAuthenticated) {
    return <Navigate to={destination} replace />;
  }

  return (
    <div className="min-h-screen bg-black flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-black text-white mb-1">LEGION LIVE</h1>
          <p className="text-white/40 text-sm">
            {isRecovery || isForgot ? 'Reset your password' : isSignUp ? 'Create your account' : 'Sign in to your account'}
          </p>
        </div>

        {isRecovery ? (
          <div className="space-y-4">
            {resetComplete ? (
              <div className="text-center space-y-3">
                <div className="text-4xl">✅</div>
                <p className="text-white font-semibold">Password updated!</p>
                <button type="button" onClick={() => window.location.replace('/')} className="text-amber-400 text-sm">
                  Continue to Legion Live
                </button>
              </div>
            ) : recoveryStatus === 'checking' ? (
              <p role="status" className="text-white/60 text-sm text-center">Checking your reset link…</p>
            ) : recoveryStatus === 'invalid' ? (
              <div className="text-center space-y-3">
                <p role="alert" className="text-red-400 text-sm">This reset link is invalid or expired.</p>
                <button type="button" className="text-amber-400 text-sm" onClick={() => {
                  setIsForgot(true);
                  navigate('/login', { replace: true });
                }}>Request a new reset link</button>
              </div>
            ) : (
              <form className="space-y-4" onSubmit={handleUpdatePassword}>
                <p className="text-white/60 text-sm text-center">Choose your new password</p>
                <input type="password" placeholder="New password (min 6 chars)" value={newPassword}
                  required minLength={6} autoComplete="new-password" aria-label="New password"
                  onChange={e=>setNewPassword(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white placeholder-white/40 focus:outline-none focus:border-amber-500" />
                {error && <p role="alert" className="text-red-400 text-sm text-center">{error}</p>}
                <button type="submit" disabled={loading}
                  className="w-full py-3 rounded-xl bg-amber-500 text-black font-bold text-sm hover:bg-amber-400 transition-colors disabled:opacity-50">
                  {loading ? 'Updating…' : 'Set New Password'}
                </button>
              </form>
            )}
          </div>
        ) : resetSent || confirmationPending ? (
          <div className="text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-green-500/20 flex items-center justify-center mx-auto">
              <span className="text-2xl">✉️</span>
            </div>
            <p role="status" className="text-white font-semibold">Check your email</p>
            <p className="text-white/50 text-sm">{resetSent
              ? <>If an account exists for <strong>{email}</strong>, you’ll receive a reset link.</>
              : <>Confirm <strong>{email}</strong> using the link in your email, then sign in.</>}
            </p>
            <button onClick={() => {
              setIsForgot(false); setResetSent(false); setIsSignUp(false); setConfirmationPending(false); setPassword('');
            }}
              className="w-full text-white/40 text-sm text-center mt-2">
              Back to sign in
            </button>
          </div>
          ) : (
          <form className="space-y-4" onSubmit={handleSubmit}>
            <input
              type="email" placeholder="Email address" value={email}
              required autoComplete="email" aria-label="Email address" disabled={loading || isLoadingAuth}
              onChange={e => setEmail(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white
                placeholder-white/40 focus:outline-none focus:border-amber-500"
            />
            {!isForgot && (
              <input
                type="password" placeholder="Password" value={password}
                required autoComplete={isSignUp ? 'new-password' : 'current-password'} aria-label="Password"
                disabled={loading || isLoadingAuth} onChange={e => setPassword(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white
                  placeholder-white/40 focus:outline-none focus:border-amber-500"
              />
            )}
            {error && <p role="alert" className="text-red-400 text-sm text-center">{error}</p>}

            {isForgot ? (
              <>
                <button type="submit" disabled={loading || isLoadingAuth}
                  className="w-full py-3 rounded-xl bg-amber-500 text-black font-bold text-sm
                    hover:bg-amber-400 transition-colors disabled:opacity-50">
                  {loading ? 'Sending…' : 'Send Reset Link'}
                </button>
                <button type="button" disabled={loading} onClick={() => { setIsForgot(false); setError(''); }}
                  className="w-full text-white/40 text-sm text-center">
                  Back to sign in
                </button>
              </>
            ) : (
              <>
                <button type="submit" disabled={loading || isLoadingAuth}
                  className="w-full py-3 rounded-xl bg-amber-500 text-black font-bold text-sm
                    hover:bg-amber-400 transition-colors disabled:opacity-50">
                  {loading ? 'Please wait…' : isSignUp ? 'Create Account' : 'Sign In'}
                </button>
                <button type="button" onClick={handleGoogleSignIn} disabled={loading || isLoadingAuth}
                  className="w-full py-3 rounded-xl bg-white text-black font-bold text-sm
                    hover:bg-gray-100 transition-colors">
                  Continue with Google
                </button>
                {!isSignUp && (
                  <button type="button" disabled={loading} onClick={() => { setIsForgot(true); setError(''); }}
                    className="w-full text-white/40 text-sm text-center">
                    Forgot password?
                  </button>
                )}
                <button type="button" disabled={loading} onClick={() => { setIsSignUp(v => !v); setError(''); }}
                  className="w-full text-white/40 text-sm text-center">
                  {isSignUp ? 'Already have an account? Sign in' : "Don't have an account? Sign up"}
                </button>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
