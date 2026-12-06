import React, { useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  KeyRound,
  LogIn,
  Mail,
  UserPlus,
} from 'lucide-react';
import { getSavedSchoolName } from '../services/pdfExport';
import { supabase } from '../services/supabaseClient';
import {
  DEFAULT_MANAGER_NAME,
  ensureUserProfile,
  mapAuthErrorMessage,
} from '../services/cloudSync';

interface AuthViewProps {
  isPasswordRecovery?: boolean;
  onPasswordRecovered?: () => void;
}

export function AuthView({
  isPasswordRecovery = false,
  onPasswordRecovered,
}: AuthViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busyAction, setBusyAction] = useState<
    'login' | 'signup' | 'reset' | 'update_password' | null
  >(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }

    setBusyAction('login');
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      if (error) {
        setErrorMsg(mapAuthErrorMessage(error));
        return;
      }
      if (data.user) {
        await ensureUserProfile(data.user, getSavedSchoolName());
      }
    } catch (err) {
      setErrorMsg(mapAuthErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignUp = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني وكلمة المرور لإنشاء حساب جديد.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('كلمة المرور يجب أن تتكون من 6 أحرف على الأقل.');
      return;
    }

    const initialSchoolName = getSavedSchoolName().trim();
    setBusyAction('signup');
    try {
      const redirectTo =
        typeof window !== 'undefined'
          ? `${window.location.origin}${window.location.pathname}`
          : undefined;

      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            full_name: DEFAULT_MANAGER_NAME,
            school_name: initialSchoolName,
          },
        },
      });

      if (error) {
        setErrorMsg(mapAuthErrorMessage(error));
        return;
      }

      if (data.user && data.session) {
        await ensureUserProfile(data.user, initialSchoolName);
        setSuccessMsg('تم إنشاء الحساب وتجهيز ملف المدير بنجاح.');
      } else {
        setSuccessMsg(
          'تم إنشاء الحساب بنجاح! تم إرسال رابط التفعيل إلى بريدك الإلكتروني، يرجى تأكيده ثم الضغط على «دخول».'
        );
      }
    } catch (err) {
      setErrorMsg(mapAuthErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg('اكتب بريدك الإلكتروني أولاً ثم اضغط على «نسيت كلمة المرور».');
      return;
    }

    setBusyAction('reset');
    try {
      const redirectTo =
        typeof window !== 'undefined'
          ? `${window.location.origin}${window.location.pathname}`
          : undefined;

      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo,
      });

      if (error) {
        setErrorMsg(mapAuthErrorMessage(error));
        return;
      }

      setSuccessMsg(
        'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني.'
      );
    } catch (err) {
      setErrorMsg(mapAuthErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdateRecoveredPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (newPassword.length < 6) {
      setErrorMsg('كلمة المرور الجديدة يجب أن تتكون من 6 أحرف على الأقل.');
      return;
    }

    setBusyAction('update_password');
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        setErrorMsg(mapAuthErrorMessage(error));
        return;
      }
      setSuccessMsg('تم تحديث كلمة المرور بنجاح.');
      onPasswordRecovered?.();
    } catch (err) {
      setErrorMsg(mapAuthErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      dir="rtl"
      className="flex min-h-screen items-center justify-center bg-gradient-to-b from-teal-50/70 via-slate-50 to-slate-100 p-4"
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-7 shadow-sm">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-700 text-white shadow-xs">
            <CalendarDays className="h-6 w-6" />
          </div>
          <h1 className="mt-3 font-display text-2xl sm:text-3xl font-bold text-slate-900">
            الجدول المدرسي
          </h1>
          <p className="mt-1 text-xs font-medium text-slate-500">
            {isPasswordRecovery ? 'تعيين كلمة مرور جديدة' : 'الدخول بالإيميل'}
          </p>
        </div>

        {isPasswordRecovery ? (
          <form
            onSubmit={handleUpdateRecoveredPassword}
            className="mt-6 space-y-4"
          >
            <div>
              <label
                htmlFor="auth-new-password"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                كلمة المرور الجديدة
              </label>
              <input
                id="auth-new-password"
                type="password"
                dir="ltr"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-xs text-teal-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                <span>{successMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busyAction !== null}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>
                {busyAction === 'update_password'
                  ? 'جارٍ الحفظ...'
                  : 'حفظ كلمة المرور الجديدة'}
              </span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                البريد الإلكتروني
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="auth-email"
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@school.edu.sa"
                  className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 pr-9 pl-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                كلمة المرور
              </label>
              <input
                id="auth-password"
                type="password"
                dir="ltr"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-xs leading-relaxed text-teal-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="space-y-2 pt-1">
              <button
                type="submit"
                disabled={busyAction !== null}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>
                  {busyAction === 'login' ? 'جارٍ الدخول...' : 'دخول'}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleSignUp}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60"
                >
                  <UserPlus className="h-3.5 w-3.5 text-teal-700" />
                  <span>
                    {busyAction === 'signup'
                      ? 'جارٍ التسجيل...'
                      : 'إنشاء حساب جديد'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleForgotPassword}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60"
                >
                  <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                  <span>
                    {busyAction === 'reset'
                      ? 'جارٍ الإرسال...'
                      : 'نسيت كلمة المرور'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
