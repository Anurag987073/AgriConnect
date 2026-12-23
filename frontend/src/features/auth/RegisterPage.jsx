import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Field from '../../components/common/Field.jsx';
import { useToast } from '../../components/common/Toast.jsx';
import { LANGUAGES, useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from './AuthContext.jsx';
import OtpVerify from './OtpVerify.jsx';
import PasswordInput from './PasswordInput.jsx';
import SocialButtons from './SocialButtons.jsx';
import Stepper from './Stepper.jsx';
import { authErrorText, decodeJwtPayload, afterSignup, socialErrorText } from './authHelpers.js';

const EMAIL = /^\S+@\S+\.\S+$/;
const PROVIDER_NAME = { google: 'Google', apple: 'Apple' };
// The roles a person can sign up as. There is deliberately NO administrator here: the one admin account is created by the site owner, never through this page.
const ROLES = [{ id: 'farmer', key: 'roleFarmer' }, { id: 'vendor', key: 'roleVendor' }, { id: 'customer', key: 'roleCustomer' }];
const ROLE_FROM_LINK = { seller: 'vendor', customer: 'customer', farmer: 'farmer' };   // links elsewhere on the site open this page with a preferred account type
const SELLER_REQUIRED = ['shopName', 'address', 'district', 'state', 'pincode'];

// Three steps: (1) verify the email with an OTP, (2) your details and account type, (3) password. The server decides the role from the
// endpoint used (farmer / vendor / customer), so there is nothing to tamper with, and it re-checks the email proof.
export default function RegisterPage() {
  const { t, lang, setLang } = useI18n();
  const { user, register: registerUser, registerSeller, registerCustomer, socialRegister } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [role, setRole] = useState(ROLE_FROM_LINK[location.state?.tab] || 'farmer');
  const [serverError, setServerError] = useState('');
  // Email OTP is compulsory; the "proof" is the signed receipt the server gave after the right code.
  const [emailProof, setEmailProof] = useState('');
  // Set when the person came through Google or Apple: { provider, idToken, email, name }. Their email is then already verified and there is no password step.
  const [social, setSocial] = useState(location.state?.social || null);
  const [step, setStep] = useState(location.state?.social ? 1 : 0);
  const { register, handleSubmit, watch, setValue, trigger, formState: { errors, isSubmitting } } = useForm({
    defaultValues: { language: lang, consent: false, name: location.state?.social?.name || '', email: location.state?.social?.email || '' } });
  const emailValue = (watch('email') || '').trim().toLowerCase();
  const vendor = role === 'vendor';
  const steps = [{ key: 'email', label: t('auth.stepEmail') }, { key: 'details', label: t('auth.stepDetails') }, ...(social ? [] : [{ key: 'password', label: t('auth.stepPassword') }])];
  const last = step === steps.length - 1;
  const sub = [t('auth.regSub1'), t('auth.regSub2'), t('auth.regSub3')][social && step === 1 ? 1 : step];

  if (user) return <Navigate to={afterSignup(location, user)} replace />;

  const onSocialToken = ({ provider, idToken, name }) => {
    const p = decodeJwtPayload(idToken);   // only to pre-fill the form; the server verifies the token again
    setSocial({ provider, idToken, email: p.email, name: name || p.name });
    if (name || p.name) setValue('name', name || p.name);
    if (p.email) setValue('email', p.email);
    setEmailProof(''); setServerError(''); setStep(1);
  };
  const clearSocial = () => { setSocial(null); setValue('email', ''); setServerError(''); setStep(0); };

  const onSubmit = async (v) => {
    setServerError('');
    if (!social && !emailProof) { setServerError(t('auth.emailVerifyNeeded')); setStep(0); return; }
    try {
      const sellerExtra = vendor ? { shopName: v.shopName.trim(), address: v.address.trim(), village: v.village?.trim() || undefined, district: v.district.trim(), state: v.state.trim(),
        pincode: v.pincode.trim(), licenceNumber: v.licenceNumber?.trim() || undefined, upiId: v.upiId?.trim() || undefined,
        bankAccountName: v.bankAccountName?.trim() || undefined, bankAccountNumber: v.bankAccountNumber?.trim() || undefined, bankIfsc: v.bankIfsc?.trim() || undefined } : {};
      let u;
      if (social) {
        u = await socialRegister({ provider: social.provider, idToken: social.idToken, portal: vendor ? 'seller' : role, name: v.name.trim(), phone: v.phone?.trim() || undefined,
          language: v.language, consent: v.consent, ...sellerExtra });
      } else {
        const base = { name: v.name.trim(), email: v.email.trim(), phone: v.phone?.trim() || undefined, emailProof, password: v.password, confirmPassword: v.confirmPassword, language: v.language, consent: v.consent };
        u = vendor ? await registerSeller({ ...base, ...sellerExtra }) : await (role === 'customer' ? registerCustomer(base) : registerUser(base));
      }
      notify(t('auth.registerSuccess', { name: u.name.split(' ')[0] }));
      navigate(afterSignup(location, u), { replace: true });   // each role lands on its own dashboard
    } catch (err) {
      // An expired or rejected Google/Apple token: start that part again instead of looping on the same error.
      if (social && err.response?.status === 401) { setServerError(socialErrorText(err, t)); setSocial(null); setStep(0); return; }
      setServerError(social ? socialErrorText(err, t) : authErrorText(err, t));
    }
  };

  const toDetails = () => {
    if (!social && !emailProof) { setServerError(t('auth.emailVerifyNeeded')); return; }
    setServerError(''); setStep(1);
  };
  const checkDetails = async () => {
    setServerError('');
    const ok = await trigger(['name', 'phone', ...(vendor ? [...SELLER_REQUIRED, 'upiId', 'bankAccountNumber', 'bankIfsc'] : [])]);
    if (!ok) return false;
    if (!social) setStep(2);
    return true;
  };
  // Enter does the same as the main button of the step.
  const onFormSubmit = (e) => {
    e.preventDefault();
    if (step === 0) toDetails();
    else if (step === 1 && !social) checkDetails();
    else handleSubmit(onSubmit)(e);
  };
  const req = (key) => errors[key] && t('seller.errRequired');
  const submitLabel = isSubmitting ? t('auth.wait') : t('auth.submitRegister');

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <div className="card p-6 sm:p-8">
        <h1 className="text-3xl font-bold">{t('auth.registerTitle')}</h1>
        <p className="mt-1 text-sm text-ink/65">{sub}</p>
        <div className="mx-auto mt-6 max-w-sm"><Stepper steps={steps} current={step} label={t('auth.regStepsLabel')} /></div>
        {location.state?.social && social && step === 1 && <p role="status" className="mt-4 rounded-lg bg-gold-light p-3 text-sm text-forest-dark">{t('auth.socialNoAccount')}</p>}

        <form onSubmit={onFormSubmit} noValidate className="mt-6 space-y-4">
          {/* Step 1: email + OTP */}
          {step === 0 && (
            <>
              <Field id="email" label={t('auth.email')} error={errors.email && t('auth.errEmail')}>
                <input id="email" type="email" className="input" autoComplete="email" {...register('email', { required: true, pattern: EMAIL })} />
                <OtpVerify channel="email" target={emailValue} valid={EMAIL.test(emailValue)} proof={emailProof} onProof={setEmailProof} hint={t('auth.emailOtpHint')} />
              </Field>
              {serverError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{serverError}</p>}
              <button type="submit" className="btn-primary w-full py-3" disabled={!emailProof}>{t('auth.continue')}</button>
              <SocialButtons mode="register" onToken={onSocialToken} disabled={isSubmitting} />
            </>
          )}

          {/* Step 2: role + details */}
          {step === 1 && (
            <>
              <div>
                <p id="role-label" className="label">{t('auth.iAmA')}</p>
                <div role="radiogroup" aria-labelledby="role-label" className="grid grid-cols-3 gap-2">
                  {ROLES.map((r) => (
                    <button key={r.id} type="button" role="radio" aria-checked={role === r.id} onClick={() => { setRole(r.id); setServerError(''); }}
                      className={`rounded-lg border px-2 py-2.5 text-sm font-semibold ${role === r.id ? 'border-forest bg-leaf-light text-forest' : 'border-earth/25 bg-white text-ink/70 hover:bg-earth-light'}`}>
                      {t(`auth.${r.key}`)}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-ink/60">{t(`auth.${ROLES.find((r) => r.id === role).key}Help`)} {t('auth.adminNoSignup')}</p>
              </div>
              {social && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-leaf-light p-3 text-sm">
                  <span>{t('auth.socialSignupAs', { provider: PROVIDER_NAME[social.provider], email: social.email || emailValue })}</span>
                  <button type="button" className="font-semibold text-forest underline" onClick={clearSocial}>{t('auth.socialUseEmail')}</button>
                </div>
              )}
              <Field id="name" label={t('auth.fullName')} error={errors.name && t('auth.errName')}>
                <input id="name" className="input" autoComplete="name" {...register('name', { required: true, minLength: 2 })} />
              </Field>
              <Field id="phone" label={t('auth.phone')} error={errors.phone && t('auth.errPhone')}>
                <input id="phone" className="input" inputMode="numeric" autoComplete="tel" maxLength={10} {...register('phone', { pattern: /^$|^[6-9]\d{9}$/ })} />
              </Field>
              <Field id="language" label={t('auth.language')}>
                <select id="language" className="input" {...register('language', { onChange: (e) => setLang(e.target.value) })}>
                  {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                </select>
              </Field>

              {vendor && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <h2 className="text-lg font-semibold sm:col-span-2">{t('seller.businessDetails')}</h2>
                  <div className="sm:col-span-2"><Field id="shopName" label={t('seller.shopName')} error={req('shopName')}><input id="shopName" className="input" {...register('shopName', { required: true, minLength: 2 })} /></Field></div>
                  <div className="sm:col-span-2"><Field id="address" label={t('seller.address')} error={req('address')}><input id="address" className="input" autoComplete="street-address" {...register('address', { required: true, minLength: 5 })} /></Field></div>
                  <Field id="village" label={t('market.village')}><input id="village" className="input" {...register('village')} /></Field>
                  <Field id="district" label={t('market.district')} error={req('district')}><input id="district" className="input" {...register('district', { required: true })} /></Field>
                  <Field id="state" label={t('market.state')} error={req('state')}><input id="state" className="input" {...register('state', { required: true })} /></Field>
                  <Field id="pincode" label={t('seller.pincode')} error={errors.pincode && t('seller.errPincode')}><input id="pincode" inputMode="numeric" className="input" {...register('pincode', { required: true, pattern: /^[1-9]\d{5}$/ })} /></Field>
                  <div className="sm:col-span-2">
                    <Field id="licenceNumber" label={t('seller.licence')}><input id="licenceNumber" className="input" {...register('licenceNumber')} /></Field>
                    <p className="mt-1 text-xs text-ink/60">{t('seller.licenceHelp')}</p>
                  </div>
                  <h2 className="text-lg font-semibold sm:col-span-2">{t('seller.payoutDetails')}</h2>
                  <p className="-mt-2 text-xs text-ink/60 sm:col-span-2">{t('seller.payoutHelp')}</p>
                  <Field id="upiId" label={t('seller.upi')} error={errors.upiId && t('seller.errUpi')}><input id="upiId" className="input" placeholder="name@bank" {...register('upiId', { pattern: /^$|^[\w.-]{2,40}@[a-zA-Z]{2,30}$/ })} /></Field>
                  <Field id="bankAccountName" label={t('seller.accountName')}><input id="bankAccountName" className="input" {...register('bankAccountName')} /></Field>
                  <Field id="bankAccountNumber" label={t('seller.accountNumber')} error={errors.bankAccountNumber && t('seller.errAccount')}><input id="bankAccountNumber" inputMode="numeric" autoComplete="off" className="input" {...register('bankAccountNumber', { pattern: /^$|^\d{9,18}$/ })} /></Field>
                  <Field id="bankIfsc" label={t('seller.ifsc')} error={errors.bankIfsc && t('seller.errIfsc')}><input id="bankIfsc" className="input uppercase" {...register('bankIfsc', { pattern: /^$|^[A-Za-z]{4}0[A-Za-z0-9]{6}$/ })} /></Field>
                </div>
              )}
            </>
          )}

          {/* Step 3: password (not needed when Google or Apple already vouched for the person) */}
          {step === 2 && !social && (
            <>
              <p className="text-sm text-ink/70">{t('auth.signingUpAs')} <strong className="break-all text-ink">{emailValue}</strong></p>
              <Field id="password" label={t('auth.password')} error={errors.password && t('auth.errPasswordShort')}>
                <PasswordInput id="password" autoComplete="new-password" {...register('password', { required: true, minLength: 8 })} />
              </Field>
              <Field id="confirmPassword" label={t('auth.confirmPassword')} error={errors.confirmPassword && t('auth.errConfirm')}>
                <PasswordInput id="confirmPassword" autoComplete="new-password" {...register('confirmPassword', { required: true, validate: (v) => v === watch('password') })} />
              </Field>
            </>
          )}

          {/* The terms are accepted on the last step, whichever it is */}
          {step > 0 && last && (
            <div>
              <label className="flex items-start gap-2 text-sm text-ink/80">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-forest" {...register('consent', { required: true })} />
                <span>{t('auth.consent')}</span>
              </label>
              {errors.consent && <p role="alert" className="field-error">{t('auth.errConsent')}</p>}
            </div>
          )}
          {step > 0 && serverError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{serverError}</p>}
          {step > 0 && (
            <div className="flex gap-3">
              <button type="button" className="btn-outline" onClick={() => { setServerError(''); setStep(step - 1); }} disabled={isSubmitting}>{t('auth.back')}</button>
              {last
                ? <button type="submit" className="btn-primary flex-1 py-3" disabled={isSubmitting}>{submitLabel}</button>
                : <button type="submit" className="btn-primary flex-1 py-3">{t('auth.continue')}</button>}
            </div>
          )}
        </form>
        <p className="mt-5 text-center text-sm text-ink/70">
          {t('auth.alreadyRegistered')} <Link className="font-semibold text-forest" to="/login" state={location.state}>{t('auth.submitLogin')}</Link>
        </p>
      </div>
    </div>
  );
}
