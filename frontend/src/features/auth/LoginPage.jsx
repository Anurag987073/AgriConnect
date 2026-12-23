import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Field from '../../components/common/Field.jsx';
import LanguageSelect from '../../components/common/LanguageSelect.jsx';
import { useToast } from '../../components/common/Toast.jsx';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from './AuthContext.jsx';
import PasswordInput from './PasswordInput.jsx';
import SocialButtons from './SocialButtons.jsx';
import { authErrorText, returnOrHome, socialErrorText } from './authHelpers.js';

const phoneOrEmail = /^(\S+@\S+\.\S+|[6-9]\d{9})$/;

// ONE login page for farmers, vendors, customers and the administrator. There is no tab and no role to pick: the server finds the account
// (POST /auth/signin) and the role it belongs to, and the person lands on that role's own dashboard.
export default function LoginPage() {
  const { t } = useI18n();
  const { user, signin, socialLogin } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState('');
  const [socialBusy, setSocialBusy] = useState(false);
  const { register, handleSubmit, getValues, formState: { errors, isSubmitting } } = useForm({ defaultValues: { remember: false } });

  if (user) return <Navigate to={returnOrHome(location, user)} replace />;

  const onSubmit = async ({ identifier, password, remember }) => {
    setServerError('');
    try {
      const u = await signin({ identifier: identifier.trim(), password, remember });
      notify(t('auth.loginSuccess', { name: u.name.split(' ')[0] }));
      navigate(returnOrHome(location, u), { replace: true });
    } catch (err) {
      setServerError(authErrorText(err, t));
    }
  };

  // Google / Apple. A person who has no account yet is sent to the signup page with their name and email already filled in.
  const onSocial = async ({ provider, idToken, name }) => {
    setServerError(''); setSocialBusy(true);
    try {
      const u = await socialLogin({ provider, idToken, remember: getValues('remember') });
      notify(t('auth.loginSuccess', { name: u.name.split(' ')[0] }));
      navigate(returnOrHome(location, u), { replace: true });
    } catch (err) {
      const details = err.response?.data?.details;
      if (err.response?.status === 404 && details?.code === 'NO_ACCOUNT') {
        navigate('/register', { state: { ...location.state, social: { provider, idToken, email: details.email, name: name || details.name } } });
        return;
      }
      setServerError(socialErrorText(err, t));
    } finally { setSocialBusy(false); }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="card p-6 sm:p-8">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-3xl font-bold">{t('auth.welcomeBack')}</h1>
          <LanguageSelect />
        </div>
        <p className="mt-1 text-sm text-ink/65">{t('auth.loginSubtitle')}</p>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-4">
          <Field id="identifier" label={t('auth.identifier')} error={errors.identifier && t('auth.errIdentifier')}>
            <input id="identifier" className="input" autoComplete="username" aria-invalid={Boolean(errors.identifier)}
              {...register('identifier', { required: true, pattern: phoneOrEmail })} />
          </Field>
          <Field id="password" label={t('auth.password')} error={errors.password && t('auth.errPasswordRequired')}>
            <PasswordInput id="password" autoComplete="current-password" aria-invalid={Boolean(errors.password)} {...register('password', { required: true })} />
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm text-ink/80">
              <input type="checkbox" className="h-4 w-4 accent-forest" {...register('remember')} /> {t('auth.remember')}
            </label>
            <Link className="text-sm font-semibold text-forest" to="/forgot-password">{t('auth.forgotLink')}</Link>
          </div>
          {serverError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{serverError}</p>}
          <button className="btn-primary w-full py-3" disabled={isSubmitting}>{isSubmitting ? t('auth.wait') : t('auth.submitLogin')}</button>
          <SocialButtons mode="login" onToken={onSocial} disabled={isSubmitting || socialBusy} />
          <p className="text-xs text-ink/60">{t('auth.socialPasswordNote')}</p>
        </form>
        <p className="mt-5 text-center text-sm text-ink/70">
          {t('auth.newHere')} <Link className="font-semibold text-forest" to="/register" state={location.state}>{t('auth.createAccount')}</Link>
        </p>
      </div>
    </div>
  );
}
