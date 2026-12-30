import React, { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import ForgotPasswordModal from '../components/ForgotPasswordModal.jsx';

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setAuthSession } = useAuth();
  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const forgotDialogRef = useRef(null);
  const redirectTarget = location.state?.from || '/admin';
  const showAuthNotice = Boolean(location.state?.authNotice);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setStatusMsg('');

    if (isRegister) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      if (isRegister) {
        const data = await apiRequest('/api/auth/admin/register', {
          method: 'POST',
          body: { name, email, password },
        });
        if (data.pendingApproval) {
          setStatusMsg(data.message);
          setIsRegister(false);
          setPassword('');
          setConfirmPassword('');
        } else if (data.token && data.user) {
          setAuthSession(data.token, data.user);
          navigate(redirectTarget, { replace: true });
        }
      } else {
        const data = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: { email, password, expectedRole: 'admin' },
        });
        setAuthSession(data.token, data.user);
        navigate(redirectTarget, { replace: true });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0F172A] px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-md">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Return to Student Portal</span>
        </Link>

        <main className="rounded-3xl border border-slate-800 bg-slate-900/90 p-7 shadow-2xl">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-md">
              {isRegister ? (
                <UserPlus className="h-6 w-6" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-6 w-6" aria-hidden="true" />
              )}
            </div>
            <h1 className="text-xl font-extrabold tracking-tight text-white">
              {isRegister ? 'Create Admin Account' : 'NIAT Prep-map Admin'}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {isRegister
                ? 'New admin accounts require approval from an existing admin before login.'
                : 'Sign in with an approved administrator account'}
            </p>
          </div>

          {showAuthNotice && !error && !isRegister && (
            <div
              role="status"
              className="mb-4 rounded-xl border border-amber-500/40 bg-amber-950/50 px-3.5 py-2.5 text-xs font-medium text-amber-200"
            >
              Administrator authentication is required to continue.
            </div>
          )}

          {statusMsg && (
            <div
              role="status"
              className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-3.5 py-2.5 text-xs font-medium text-emerald-200"
            >
              {statusMsg}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-rose-200"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister && (
              <div>
                <label htmlFor="admin-name" className="mb-1 block text-xs font-semibold text-slate-300">
                  Full Name
                </label>
                <input
                  id="admin-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                  className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 text-sm text-white placeholder:text-slate-500"
                />
              </div>
            )}

            <div>
              <label htmlFor="admin-email" className="mb-1 block text-xs font-semibold text-slate-300">
                Admin Email
              </label>
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter admin email"
                className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="admin-password" className="text-xs font-semibold text-slate-300">
                  Password
                </label>
                <button
                  type="button"
                  aria-pressed={showPass}
                  onClick={() => setShowPass((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-400 hover:text-indigo-300"
                >
                  {showPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  <span>{showPass ? 'Hide' : 'Show'}</span>
                </button>
              </div>
              <input
                id="admin-password"
                type={showPass ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isRegister ? 'Minimum 6 characters' : 'Enter password'}
                className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            {isRegister && (
              <div>
                <label htmlFor="admin-confirm-password" className="mb-1 block text-xs font-semibold text-slate-300">
                  Confirm Password
                </label>
                <input
                  id="admin-confirm-password"
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 text-sm text-white placeholder:text-slate-500"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {isRegister ? <UserPlus className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
              <span>
                {busy
                  ? isRegister
                    ? 'Submitting Request...'
                    : 'Authenticating...'
                  : isRegister
                    ? 'Create Admin Account'
                    : 'Sign In'}
              </span>
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setIsRegister((r) => !r);
                  setError('');
                  setStatusMsg('');
                }}
                className="font-semibold text-indigo-300 hover:text-indigo-200 hover:underline"
              >
                {isRegister ? 'Already approved? Sign in' : 'Create new admin account'}
              </button>

              {!isRegister && (
                <button
                  type="button"
                  onClick={() => forgotDialogRef.current?.showModal()}
                  className="font-semibold text-slate-400 hover:text-indigo-200 hover:underline"
                >
                  Forgot password?
                </button>
              )}
            </div>
          </form>
        </main>
      </div>

      <ForgotPasswordModal
        dialogRef={forgotDialogRef}
        initialEmail={email}
        onResetSuccess={(resetEmail, msg) => {
          setIsRegister(false);
          setEmail(resetEmail);
          setPassword('');
          setError('');
          setStatusMsg(msg);
        }}
      />
    </div>
  );
}
