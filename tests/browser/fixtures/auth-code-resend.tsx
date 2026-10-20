import React, { useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ClerkAuthForm } from '../../../src/components/entry/EntryFlow';
import '../../../src/index.css';
import i18n from '../../../src/i18n';

// Local fixture only: no Clerk connection, accounts, email, or passwords are sent.
const realNow = Date.now;
let clockOffset = 0;
Date.now = () => realNow() + clockOffset;
void i18n.changeLanguage('zh');

type Scenario = 'register' | 'first' | 'second' | 'reset' | 'forced_reset' | 'existing' | 'missing';
type Outcome = 'success' | 'network' | 'limited' | 'pending';
function Review() {
  const [scenario, setScenario] = useState<Scenario>('register');
  const [revision, setRevision] = useState(0);
  const [outcome, setOutcome] = useState<Outcome>('success');
  const outcomeRef = useRef(outcome);
  outcomeRef.current = outcome;
  const release = useRef<(() => void) | null>(null);
  const [stats, setStats] = useState({
    creates: 0,
    sends: 0,
    resends: 0,
    verifies: 0,
    sessions: 0,
  });
  const [locale, setLocale] = useState('zh');
  const mode =
    scenario === 'register' || scenario === 'existing'
      ? 'register'
      : scenario === 'reset' || scenario === 'missing'
        ? 'forgot_password'
        : 'login';
  const resources = useMemo(() => {
    let sent = false;
    const send = async () => {
      if (sent) {
        setStats((s) => ({ ...s, resends: s.resends + 1 }));
        if (outcomeRef.current === 'network') throw new Error('Local network failure');
        if (outcomeRef.current === 'limited') throw { status: 429, retryAfter: 90 };
        if (outcomeRef.current === 'pending')
          await new Promise<void>((resolve) => {
            release.current = resolve;
          });
      } else {
        sent = true;
        setStats((s) => ({ ...s, sends: s.sends + 1 }));
      }
    };
    const verify = async () => {
      setStats((s) => ({ ...s, verifies: s.verifies + 1 }));
      return { createdSessionId: 'local_test_session' };
    };
    const signUp = {
      create: async () => {
        setStats((s) => ({ ...s, creates: s.creates + 1 }));
        if (scenario === 'existing') throw { errors: [{ code: 'form_identifier_exists' }] };
        return signUp;
      },
      prepareEmailAddressVerification: send,
      attemptEmailAddressVerification: verify,
    };
    const signIn = {
      status:
        scenario === 'second'
          ? 'needs_second_factor'
          : scenario === 'forced_reset'
            ? 'needs_new_password'
            : 'needs_first_factor',
      supportedFirstFactors: [
        { strategy: 'email_code', emailAddressId: 'local_first' },
        { strategy: 'reset_password_email_code', emailAddressId: 'local_reset' },
      ],
      supportedSecondFactors: [{ strategy: 'email_code', emailAddressId: 'local_second' }],
      create: async (params: { strategy?: string }) => {
        setStats((s) => ({ ...s, creates: s.creates + 1 }));
        if (scenario === 'missing') throw { errors: [{ code: 'form_identifier_not_found' }] };
        if (params.strategy === 'reset_password_email_code') await send();
        return signIn;
      },
      prepareFirstFactor: send,
      prepareSecondFactor: send,
      attemptFirstFactor: verify,
      attemptSecondFactor: verify,
    };
    const setActive = async () => {
      setStats((s) => ({ ...s, sessions: s.sessions + 1 }));
    };
    return {
      signUpState: { isLoaded: true, signUp, setActive } as unknown as Parameters<
        typeof ClerkAuthForm
      >[0]['signUpState'],
      signInState: { isLoaded: true, signIn, setActive } as unknown as Parameters<
        typeof ClerkAuthForm
      >[0]['signInState'],
    };
  }, [scenario, revision]);

  const reset = () => {
    setRevision((n) => n + 1);
    setStats({ creates: 0, sends: 0, resends: 0, verifies: 0, sessions: 0 });
  };
  return (
    <main style={{ background: '#b38250', color: '#24140d', minHeight: '100vh', padding: 16 }}>
      <aside style={{ background: '#fff9dc', padding: 12, marginBottom: 16 }}>
        <p>Local QA only · mocked delivery · no email or credentials leave this page</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, margin: '12px 0' }}>
          <label>
            Scenario{' '}
            <select
              value={scenario}
              onChange={(e) => {
                setScenario(e.target.value as Scenario);
                reset();
              }}
            >
              <option value="register">Registration</option>
              <option value="first">Login first factor</option>
              <option value="second">Login second factor</option>
              <option value="reset">Password reset</option>
              <option value="forced_reset">Forced password reset</option>
              <option value="existing">Existing registration (obscured)</option>
              <option value="missing">Missing reset account (obscured)</option>
            </select>
          </label>
          <label>
            Resend outcome{' '}
            <select value={outcome} onChange={(e) => setOutcome(e.target.value as Outcome)}>
              <option value="success">Success</option>
              <option value="network">Network failure</option>
              <option value="limited">429, retry after 90s</option>
              <option value="pending">Hold response</option>
            </select>
          </label>
          <button
            onClick={() => {
              clockOffset += 31_000;
              window.dispatchEvent(new Event('focus'));
            }}
          >
            Advance local clock 31s
          </button>
          <button onClick={() => release.current?.()}>Release held response</button>
          <button onClick={reset}>Reset form</button>
          <button
            onClick={() => {
              const next = locale === 'zh' ? 'en' : 'zh';
              setLocale(next);
              void i18n.changeLanguage(next);
            }}
          >
            ZH / EN
          </button>
        </div>
        <output aria-label="Mock calls">{JSON.stringify(stats)}</output>
      </aside>
      <ClerkAuthForm
        key={`${scenario}:${revision}`}
        mode={mode}
        externalError=""
        registrationEmail="example@mails.tsinghua.edu.cn"
        onBack={reset}
        onForgotPassword={() => {
          setScenario('reset');
          reset();
        }}
        {...resources}
      />
    </main>
  );
}
const root = createRoot(document.getElementById('root')!);
root.render(<Review />);
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    root.unmount();
    Date.now = realNow;
  });
