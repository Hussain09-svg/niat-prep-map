import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Mail, X } from 'lucide-react';
import { apiRequest } from '../lib/api.js';

export default function ForgotPasswordModal({ dialogRef, initialEmail = '', onResetSuccess }) {
  const [step, setStep] = useState('request'); // 'request' | 'verify'
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [devResetCode, setDevResetCode] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialEmail) setEmail(initialEmail);
  }, [initialEmail]);

  function resetModalState() {
    setStep('request');
    setCode('');
    setNewPassword('');
    setConfirmPassword('');
    setDevResetCode('');
    setStatusMsg('');
    setErrorMsg('');
  }

  async function handleSendCode(e) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const data = await apiRequest('/api/auth/forgot-password', {
        method: 'POST',
        body: { email },
      });
      setStep('verify');
      setDevResetCode(data.devResetCode || '');
      setStatusMsg(data.message || 'Verification code sent to your email.');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    if (newPassword.length < 6) {
      setErrorMsg('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const data = await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: { email, code, newPassword },
      });
      onResetSuccess?.(email, data.message || 'Password updated! Sign in with your new password.');
      resetModalState();
      dialogRef.current?.close();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      onClose={resetModalState}
      aria-labelledby="forgot-password-title"
      className="m-auto w-[min(94vw,28rem)] rounded-3xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h1 id="forgot-password-title" className="text-base font-extrabold text-slate-900">
              Reset Password
            </h1>
            <p className="text-xs text-slate-500">
              {step === 'request'
                ? 'Receive a 6-digit verification code in your email.'
                : 'Enter the code sent to your email and choose a new password.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close reset password modal"
          className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="space-y-4 px-6 py-5">
        <div aria-live="polite">
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}
        </div>

        {step === 'request' ? (
          <form onSubmit={handleSendCode} className="space-y-4">
            <div>
              <label htmlFor="forgot-email" className="mb-1 block text-xs font-semibold text-slate-700">
                Registered Email Address
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="min-h-11 w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Mail className="h-4 w-4" />
                <span>{busy ? 'Sending...' : 'Send Code to Email'}</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleResetPassword} className="space-y-4">
            {devResetCode && (
              <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs">
                <div>
                  <p className="font-bold text-amber-900">Dev-Mode Email Code (No SMTP)</p>
                  <p className="font-mono text-base font-extrabold tracking-widest text-amber-800">
                    {devResetCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCode(devResetCode)}
                  className="rounded-lg bg-amber-600 px-2.5 py-1.5 font-semibold text-white hover:bg-amber-700"
                >
                  Auto-fill
                </button>
              </div>
            )}

            <div>
              <label htmlFor="reset-code" className="mb-1 block text-xs font-semibold text-slate-700">
                6-Digit Email Code
              </label>
              <input
                id="reset-code"
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                autoComplete="one-time-code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder="Enter 6-digit code"
                className="min-h-11 w-full rounded-xl border border-slate-300 px-3.5 text-center font-mono text-base tracking-widest text-slate-900"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="reset-new-password" className="text-xs font-semibold text-slate-700">
                  New Password
                </label>
                <button
                  type="button"
                  aria-pressed={showPass}
                  onClick={() => setShowPass((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  {showPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  <span>{showPass ? 'Hide' : 'Show'}</span>
                </button>
              </div>
              <input
                id="reset-new-password"
                type={showPass ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="min-h-11 w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="reset-confirm-password" className="mb-1 block text-xs font-semibold text-slate-700">
                Confirm New Password
              </label>
              <input
                id="reset-confirm-password"
                type={showPass ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="min-h-11 w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setStep('request')}
                  className="font-semibold text-slate-500 hover:text-slate-800"
                >
                  Change email
                </button>
                <button
                  type="button"
                  onClick={handleSendCode}
                  disabled={busy}
                  className="font-semibold text-indigo-600 hover:underline"
                >
                  Resend code
                </button>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {busy ? 'Updating...' : 'Reset Password'}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
