import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { fetchOwnerStatus, loginOwner, setupOwnerPassword } from '../../api';

interface OwnerAuthGateProps {
  onAuthenticated: (token: string) => void;
}

export function OwnerAuthGate({ onAuthenticated }: OwnerAuthGateProps) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [envManaged, setEnvManaged] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchOwnerStatus()
      .then((res) => {
        if (!active) return;
        setConfigured(res.configured);
        setEnvManaged(res.envManaged);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to reach Admin portal.');
        setConfigured(true);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (configured === false) {
      if (password.length < 6) {
        setError('Create a password of at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        const { token } = await setupOwnerPassword(password);
        onAuthenticated(token);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Setup failed.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password) {
      setError('Enter your Admin password.');
      return;
    }
    setLoading(true);
    try {
      const { token } = await loginOwner(password);
      onAuthenticated(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  }

  if (configured === null) {
    return (
      <main className="max-w-[1280px] mx-auto px-6 py-20 flex justify-center">
        <div className="w-full max-w-md bg-white border border-[#E5E5E0] rounded-lg p-8 animate-pulse space-y-4">
          <div className="h-6 w-48 bg-[#EAEAE4] rounded" />
          <div className="h-4 w-full bg-[#EAEAE4] rounded" />
          <div className="h-10 w-full bg-[#EAEAE4] rounded" />
        </div>
      </main>
    );
  }

  const isFirstRun = configured === false;

  return (
    <main className="max-w-[1280px] mx-auto px-6 py-16 flex justify-center">
      <div className="w-full max-w-md bg-white border border-[#E5E5E0] rounded-lg p-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-md bg-[#F6F6F4] border border-[#E5E5E0] flex items-center justify-center text-[#141413]">
            {isFirstRun ? <ShieldCheck className="w-5 h-5" /> : <KeyRound className="w-5 h-5" />}
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-[#141413]">
              {isFirstRun ? 'Claim Admin Access' : 'Admin Sign-In'}
            </h1>
            <p className="text-xs text-[#5C5C58]">
              Private cost basis, profit margins &amp; inventory management
            </p>
          </div>
        </div>

        <p className="text-sm text-[#5C5C58] leading-relaxed mb-6">
          {isFirstRun
            ? 'Set your private admin password to protect your purchase costs, profit margins, inventory uploads, and custom discount codes.'
            : envManaged
            ? 'Enter the admin passcode configured in your server environment to unlock private financial metrics.'
            : 'Enter your Admin password to view how much you paid per item, track profits, and upload new stock.'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="owner-password" className="block text-xs font-medium text-[#141413] mb-1.5">
              {isFirstRun ? 'Create Admin Password' : 'Admin Password'}
            </label>
            <input
              id="owner-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isFirstRun ? 'Minimum 6 characters' : 'Enter admin password'}
              autoFocus
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4D4CE] rounded-md text-[#141413] focus:outline-none focus:border-[#141413]"
            />
          </div>

          {isFirstRun && (
            <div>
              <label
                htmlFor="owner-password-confirm"
                className="block text-xs font-medium text-[#141413] mb-1.5"
              >
                Confirm Password
              </label>
              <input
                id="owner-password-confirm"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4D4CE] rounded-md text-[#141413] focus:outline-none focus:border-[#141413]"
              />
            </div>
          )}

          {error && (
            <p className="text-xs text-[#C83226]" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#141413] hover:bg-[#C83226] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
          >
            {loading
              ? 'Verifying...'
              : isFirstRun
              ? 'Set Password & Open Admin'
              : 'Sign In to Admin'}
          </button>
        </form>
      </div>
    </main>
  );
}
