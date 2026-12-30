import React, { useState } from 'react';
import { HiEye, HiEyeSlash, HiLockClosed } from 'react-icons/hi2';
import { login } from '../lib/runner';
import FoldIcon from './FoldIcon';
import { button, CARD, CARD_TITLE, FIELD, ICON_BUTTON, SMALL_FOLD, TEXT } from './ui';

/** Shown in place of the Library, Party and History tabs until the access key (`AUTH_TOKEN`) has been entered. */
const SignInForm: React.FC<{ onSignedIn: () => void }> = ({ onSignedIn }) => {
  const [key, setKey] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!key || busy) return;
    setBusy(true);
    setError(null);
    const problem = await login(key).catch(() => 'HouseParty did not answer. Check that it is running, then try again.');
    setBusy(false);
    if (problem) return setError(problem);
    onSignedIn();
  };

  return (
    <section aria-labelledby="sign-in-title" className={`view-enter mx-auto max-w-md ${CARD} px-5 sm:px-8 py-8`}>
      <div className="text-center">
        <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-white/10 text-slate-200">
          <HiLockClosed aria-hidden="true" className="h-5 w-5" />
        </span>
        <h2 id="sign-in-title" className={CARD_TITLE}>
          Sign in
        </h2>
        <p className="mt-1 text-sm text-slate-400">Enter the access key to open your library and radio.</p>
      </div>
      <form onSubmit={submit} className="mt-6 text-left">
        {/* Password managers file the key under a name. */}
        <input type="text" name="username" autoComplete="username" value="HouseParty" readOnly hidden />
        <label htmlFor="access-key" className="block text-sm font-medium text-slate-200">
          Access key
        </label>
        <div className="relative mt-2">
          <input
            id="access-key"
            name="password"
            type={shown ? 'text' : 'password'}
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setError(null);
            }}
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={error !== null}
            aria-describedby={error ? 'access-key-error' : undefined}
            className={`${FIELD} w-full py-3 pl-4 pr-12 text-base`}
          />
          <button
            type="button"
            onClick={() => setShown(!shown)}
            aria-label={shown ? 'Hide access key' : 'Show access key'}
            title={shown ? 'Hide' : 'Show'}
            className={`${ICON_BUTTON} absolute right-1.5 top-1/2 -translate-y-1/2`}
          >
            {shown ? <HiEyeSlash aria-hidden="true" className="h-4 w-4" /> : <HiEye aria-hidden="true" className="h-4 w-4" />}
          </button>
        </div>
        {error && (
          <p id="access-key-error" role="alert" className={`mt-2 text-sm ${TEXT.error}`}>
            {error}
          </p>
        )}
        <button type="submit" disabled={!key || busy} className={`${button('primary', 'lg')} mt-4 w-full`}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <details className="mt-5 text-left text-xs text-slate-400">
        <summary className={SMALL_FOLD}>
          <FoldIcon small /> Where do I find the access key?
        </summary>
        <p className="mt-1">
          Whoever set up HouseParty chose it: it is the value of <span className="font-mono text-slate-300">AUTH_TOKEN</span>, usually in
          the <span className="font-mono text-slate-300">.env</span> file next to{' '}
          <span className="font-mono text-slate-300">compose.yaml</span>. This browser then stays signed in for 30 days.
        </p>
      </details>
    </section>
  );
};

export default SignInForm;
