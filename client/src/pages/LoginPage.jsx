import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import ForgotPasswordModal from '../components/ForgotPasswordModal.jsx';

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, setAuthSession, updateSemester, selectedSemester } = useAuth();

  const [authTab, setAuthTab] = useState('email'); // 'email' | 'magic' | 'phone'
  const [isRegister, setIsRegister] = useState(false);

  // Email / Password state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Magic Link state
  const [magicEmail, setMagicEmail] = useState('');
  const [magicTokenInput, setMagicTokenInput] = useState('');
  const [devMagicInfo, setDevMagicInfo] = useState(null);

  // Phone OTP state
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpName, setOtpName] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devOtpCode, setDevOtpCode] = useState('');

  const [semesterChoice, setSemesterChoice] = useState(selectedSemester || 3);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const forgotDialogRef = useRef(null);

  // Handle direct magic link URL verification
  useEffect(() => {
    const token = searchParams.get('magicToken');
    const urlEmail = searchParams.get('email');
    if (token && urlEmail) {
      setAuthTab('magic');
      setMagicEmail(urlEmail);
      setMagicTokenInput(token);
      verifyMagicToken(urlEmail, token);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  async function verifyMagicToken(targetEmail, tokenValue) {
    setBusy(true);
    setErrorMsg('');
    try {
      const data = await apiRequest('/api/auth/magic-link/verify', {
        method: 'POST',
        body: { email: targetEmail, token: tokenValue },
      });
      setAuthSession(data.token, data.user);
      navigate('/');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleEmailSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
      const body = isRegister
        ? { name, email, password, selected_semester: semesterChoice }
        : { email, password };
      const data = await apiRequest(endpoint, { method: 'POST', body });
      setAuthSession(data.token, data.user);
      navigate(data.user.role === 'admin' ? '/admin' : '/');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleMagicRequest(e) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const data = await apiRequest('/api/auth/magic-link/request', {
        method: 'POST',
        body: { email: magicEmail },
      });
      setDevMagicInfo(data);
      setStatusMsg('Magic link generated! Use the dev preview token below to sign in.');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestOtp(e) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const data = await apiRequest('/api/auth/otp/request', {
        method: 'POST',
        body: { phone },
      });
      setOtpSent(true);
      setDevOtpCode(data.devOtp || '');
      setStatusMsg('6-digit OTP dispatched. Check dev-mode OTP banner below for local testing.');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg('');
    try {
      const data = await apiRequest('/api/auth/otp/verify', {
        method: 'POST',
        body: { phone, otp, name: otpName },
      });
      setAuthSession(data.token, data.user);
      navigate('/');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-indigo-600"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Prep-map</span>
          </Link>
          <Link
            to="/admin/login"
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <ShieldCheck className="h-4 w-4 text-indigo-600" />
            <span>Admin Portal</span>
          </Link>
        </div>

        <main className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-sm">
              <GraduationCap className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              {user ? 'Student Profile & Preferences' : 'Sign in to NIAT Prep-map'}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Save starred questions, syllabus progress, and AI Revision Decks.
            </p>
          </div>

          {user ? (
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Signed In As</p>
                <p className="mt-1 text-base font-bold text-slate-900">{user.name}</p>
                <p className="text-sm text-slate-600">{user.email || user.phone}</p>
              </div>

              <div>
                <label htmlFor="profile-sem-select" className="mb-1.5 block text-sm font-semibold text-slate-700">
                  Active Semester
                </label>
                <select
                  id="profile-sem-select"
                  value={selectedSemester}
                  onChange={(e) => updateSemester(Number(e.target.value))}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  {Array.from({ length: 8 }, (_, idx) => (
                    <option key={idx + 1} value={idx + 1}>
                      Semester {idx + 1} (B.Tech CSE)
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="min-h-12 flex-1 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Go to Dashboard
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Tab Switcher */}
              <div
                role="tablist"
                aria-label="Sign in method"
                className="mb-6 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1"
              >
                {[
                  { id: 'email', label: 'Email & Pass', icon: KeyRound },
                  { id: 'magic', label: 'Magic Link', icon: Mail },
                  { id: 'phone', label: 'Phone OTP', icon: Phone },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = authTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setAuthTab(tab.id);
                        setErrorMsg('');
                        setStatusMsg('');
                      }}
                      className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition ${
                        active ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div aria-live="polite">
                {errorMsg && (
                  <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
                    {errorMsg}
                  </div>
                )}
                {statusMsg && (
                  <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
                    {statusMsg}
                  </div>
                )}
              </div>

              {/* Tab 1: Email + Password */}
              {authTab === 'email' && (
                <form onSubmit={handleEmailSubmit} className="space-y-4">
                  {isRegister && (
                    <>
                      <div>
                        <label htmlFor="reg-name" className="mb-1 block text-sm font-semibold text-slate-700">
                          Full Name
                        </label>
                        <input
                          id="reg-name"
                          name="name"
                          type="text"
                          required
                          autoComplete="name"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Aarav Sharma"
                          className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900"
                        />
                      </div>
                      <div>
                        <label htmlFor="reg-sem" className="mb-1 block text-sm font-semibold text-slate-700">
                          Current Semester
                        </label>
                        <select
                          id="reg-sem"
                          value={semesterChoice}
                          onChange={(e) => setSemesterChoice(Number(e.target.value))}
                          className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900"
                        >
                          {Array.from({ length: 8 }, (_, idx) => (
                            <option key={idx + 1} value={idx + 1}>
                              Semester {idx + 1}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}

                  <div>
                    <label htmlFor="login-email" className="mb-1 block text-sm font-semibold text-slate-700">
                      College Email
                    </label>
                    <input
                      id="login-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="username"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck="false"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label htmlFor="login-password" className="text-sm font-semibold text-slate-700">
                        Password
                      </label>
                      <button
                        type="button"
                        aria-pressed={showPassword}
                        onClick={() => setShowPassword((s) => !s)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                      >
                        {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        <span>{showPassword ? 'Hide' : 'Show'}</span>
                      </button>
                    </div>
                    <input
                      id="login-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={isRegister ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-12 w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {busy ? 'Signing in...' : isRegister ? 'Create Student Account' : 'Sign In with Email'}
                  </button>

                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => setIsRegister((r) => !r)}
                      className="font-semibold text-indigo-600 hover:underline"
                    >
                      {isRegister ? 'Already have an account? Sign in' : 'New student? Create an account'}
                    </button>
                    {!isRegister && (
                      <button
                        type="button"
                        onClick={() => forgotDialogRef.current?.showModal()}
                        className="font-semibold text-slate-600 hover:text-indigo-600 hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                </form>
              )}

              {/* Tab 2: Magic Link */}
              {authTab === 'magic' && (
                <div className="space-y-4">
                  <form onSubmit={handleMagicRequest} className="space-y-4">
                    <div>
                      <label htmlFor="magic-email" className="mb-1 block text-sm font-semibold text-slate-700">
                        Email Address
                      </label>
                      <input
                        id="magic-email"
                        type="email"
                        required
                        autoComplete="email"
                        autoCorrect="off"
                        autoCapitalize="none"
                        value={magicEmail}
                        onChange={(e) => setMagicEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-12 w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      Send Magic Sign-In Link
                    </button>
                  </form>

                  {devMagicInfo?.devMagicToken && (
                    <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-3.5 text-xs">
                      <p className="font-bold text-indigo-900">Dev-Mode Magic Link Token</p>
                      <p className="mt-1 break-all font-mono text-indigo-700">{devMagicInfo.devMagicToken}</p>
                      <button
                        type="button"
                        onClick={() => verifyMagicToken(magicEmail, devMagicInfo.devMagicToken)}
                        className="mt-2.5 inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Verify &amp; Sign In Now</span>
                      </button>
                    </div>
                  )}

                  {magicTokenInput && !devMagicInfo && (
                    <button
                      type="button"
                      onClick={() => verifyMagicToken(magicEmail, magicTokenInput)}
                      className="min-h-11 w-full rounded-xl border border-indigo-300 bg-indigo-50 text-sm font-semibold text-indigo-700"
                    >
                      Complete Magic Link Sign-In
                    </button>
                  )}
                </div>
              )}

              {/* Tab 3: Phone OTP */}
              {authTab === 'phone' && (
                <div className="space-y-4">
                  <form onSubmit={otpSent ? handleVerifyOtp : handleRequestOtp} className="space-y-4">
                    <div>
                      <label htmlFor="otp-phone" className="mb-1 block text-sm font-semibold text-slate-700">
                        Phone Number
                      </label>
                      <input
                        id="otp-phone"
                        type="tel"
                        required
                        autoComplete="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+919876543210"
                        className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900"
                      />
                    </div>

                    {otpSent && (
                      <>
                        <div>
                          <label htmlFor="otp-name" className="mb-1 block text-sm font-semibold text-slate-700">
                            Your Name (optional for existing users)
                          </label>
                          <input
                            id="otp-name"
                            type="text"
                            autoComplete="name"
                            value={otpName}
                            onChange={(e) => setOtpName(e.target.value)}
                            placeholder="Student Name"
                            className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900"
                          />
                        </div>
                        <div>
                          <label htmlFor="otp-code" className="mb-1 block text-sm font-semibold text-slate-700">
                            6-Digit OTP Code
                          </label>
                          <input
                            id="otp-code"
                            type="text"
                            inputMode="numeric"
                            pattern="\d{6}"
                            maxLength={6}
                            autoComplete="one-time-code"
                            required
                            value={otp}
                            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                            placeholder="Enter 6-digit OTP"
                            className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 text-center font-mono text-lg tracking-widest text-slate-900"
                          />
                        </div>
                      </>
                    )}

                    {devOtpCode && (
                      <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs">
                        <div>
                          <p className="font-bold text-amber-900">Dev-Mode OTP</p>
                          <p className="font-mono text-base font-extrabold tracking-widest text-amber-800">
                            {devOtpCode}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setOtp(devOtpCode)}
                          className="rounded-lg bg-amber-600 px-2.5 py-1.5 font-semibold text-white hover:bg-amber-700"
                        >
                          Auto-fill
                        </button>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-12 w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {otpSent ? 'Verify OTP & Sign In' : 'Send OTP'}
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      <ForgotPasswordModal
        dialogRef={forgotDialogRef}
        initialEmail={email}
        onResetSuccess={(resetEmail, msg) => {
          setAuthTab('email');
          setIsRegister(false);
          setEmail(resetEmail);
          setPassword('');
          setErrorMsg('');
          setStatusMsg(msg);
        }}
      />
    </div>
  );
}
