import { useEffect, useState } from 'react';
import { Delete, Heart, Lock, Unlock } from 'lucide-react';
import { ApiError, setupInitialPin, unlockWithPin, type PinSessionAuth } from '../lib/api';
import type { PinStatus } from '../types';

interface PinLockScreenProps {
  pinStatus: PinStatus;
  onUnlocked: (session: PinSessionAuth) => void;
  onOpenPublicSlug: (slug: string) => void;
}

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function PinLockScreen({
  pinStatus,
  onUnlocked,
  onOpenPublicSlug,
}: PinLockScreenProps) {
  const isSetupMode = !pinStatus.configured;

  const [selectedLength, setSelectedLength] = useState<4 | 6>(pinStatus.pinLength || 4);
  const [setupStage, setSetupStage] = useState<'enter' | 'confirm'>('enter');
  const [firstPin, setFirstPin] = useState('');

  const [pinValue, setPinValue] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const [showPublicLinkForm, setShowPublicLinkForm] = useState(false);
  const [publicCodeInput, setPublicCodeInput] = useState('');

  useEffect(() => {
    setSelectedLength(pinStatus.pinLength || 4);
  }, [pinStatus.pinLength]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const triggerError = (msg: string, retrySeconds?: number) => {
    setErrorMessage(msg);
    setShakeKey((k) => k + 1);
    setPinValue('');
    if (retrySeconds && retrySeconds > 0) {
      setCooldownSeconds(retrySeconds);
    }
  };

  const submitPin = async (codeToSubmit: string) => {
    if (submitting || cooldownSeconds > 0) return;

    if (isSetupMode) {
      if (codeToSubmit.length !== selectedLength) {
        triggerError(`Enter all ${selectedLength} digits.`);
        return;
      }
      if (setupStage === 'enter') {
        setFirstPin(codeToSubmit);
        setPinValue('');
        setSetupStage('confirm');
        setErrorMessage(null);
        return;
      }
      if (codeToSubmit !== firstPin) {
        setSetupStage('enter');
        setFirstPin('');
        triggerError('PINs did not match. Please enter your new PIN again.');
        return;
      }

      setSubmitting(true);
      setErrorMessage(null);
      try {
        const session = await setupInitialPin(codeToSubmit);
        onUnlocked(session);
      } catch (err) {
        triggerError(err instanceof Error ? err.message : 'Failed to save PIN.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Standard unlock mode
    if (codeToSubmit.length !== 4 && codeToSubmit.length !== 6) {
      triggerError(`Enter your ${selectedLength}-digit PIN.`);
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const session = await unlockWithPin(codeToSubmit);
      onUnlocked(session);
    } catch (err) {
      if (err instanceof ApiError) {
        triggerError(err.message, err.retryAfterSeconds);
      } else {
        triggerError('Incorrect PIN. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDigitPress = (digit: string) => {
    if (submitting || cooldownSeconds > 0) return;
    if (pinValue.length >= selectedLength) return;
    setErrorMessage(null);
    const next = pinValue + digit;
    setPinValue(next);
  };

  const handleBackspace = () => {
    if (submitting) return;
    setErrorMessage(null);
    setPinValue((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    if (submitting) return;
    setErrorMessage(null);
    setPinValue('');
    if (isSetupMode && setupStage === 'confirm') {
      setSetupStage('enter');
      setFirstPin('');
    }
  };

  // Physical keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showPublicLinkForm) return;
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        handleDigitPress(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void submitPin(pinValue);
      } else if (e.key === 'Escape') {
        handleClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleOpenPublicSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = publicCodeInput.trim();
    if (!raw) return;
    let extracted = raw;
    try {
      if (raw.startsWith('http://') || raw.startsWith('https://')) {
        const parsed = new URL(raw);
        extracted =
          parsed.searchParams.get('surprise') || parsed.pathname.split('/').pop() || raw;
      }
    } catch {
      // keep raw
    }
    onOpenPublicSlug(extracted);
  };

  const activeDotsCount = selectedLength;

  return (
    <div className="min-h-screen relative overflow-hidden bg-gradient-to-br from-[#0e0517] via-[#1f0b33] to-[#34114c] text-white flex flex-col items-center justify-center px-4 py-10">
      {/* Ambient romantic plum & rose radial lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[540px] h-[540px] rounded-full bg-[#db2777]/20 blur-[130px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-36 right-1/4 w-[440px] h-[440px] rounded-full bg-[#7e22ce]/25 blur-[130px]"
      />

      <div className="relative z-10 w-full max-w-md flex flex-col items-center space-y-6">
        {/* Glowing Heart Animation */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="relative w-16 h-16 rounded-full bg-white/[0.08] border border-white/20 backdrop-blur-md flex items-center justify-center animate-heart-glow">
            <Heart className="w-7 h-7 text-[#fb7185] fill-[#f43f5e]" />
          </div>
          <div className="space-y-1">
            <p className="text-xs tracking-wide text-[#f9a8d4]/90 font-medium">
              Surprise Code Private Creator
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-medium text-white">
              {isSetupMode
                ? setupStage === 'enter'
                  ? 'Set Private PIN'
                  : 'Confirm Your PIN'
                : 'Unlock Dashboard'}
            </h1>
          </div>
        </div>

        {/* Glassmorphism PIN Panel */}
        <div
          key={shakeKey}
          className={`w-full rounded-3xl bg-white/[0.08] backdrop-blur-xl border p-6 sm:p-8 shadow-[0_32px_70px_-15px_rgba(8,2,16,0.85)] transition-colors ${
            errorMessage
              ? 'border-[#fb7185]/70 animate-pin-shake'
              : 'border-white/15'
          }`}
        >
          {/* Setup 4-digit vs 6-digit toggle */}
          {isSetupMode && setupStage === 'enter' && (
            <div className="flex items-center justify-center gap-1.5 p-1 rounded-xl bg-black/25 border border-white/10 mb-6">
              <button
                type="button"
                onClick={() => {
                  setSelectedLength(4);
                  setPinValue('');
                }}
                className={`flex-1 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  selectedLength === 4
                    ? 'bg-[#e11d48] text-white'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                4-Digit PIN
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedLength(6);
                  setPinValue('');
                }}
                className={`flex-1 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  selectedLength === 6
                    ? 'bg-[#e11d48] text-white'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                6-Digit PIN
              </button>
            </div>
          )}

          <p className="text-center text-xs sm:text-sm text-white/75 mb-5">
            {isSetupMode
              ? setupStage === 'enter'
                ? `Choose a ${selectedLength}-digit PIN to protect your private surprises and couple photos.`
                : `Re-enter your ${selectedLength}-digit PIN to confirm.`
              : `Enter your ${selectedLength}-digit PIN to open your Surprise Code workspace.`}
          </p>

          {/* PIN Dot Indicators */}
          <div
            className="flex items-center justify-center gap-3.5 mb-5"
            aria-label={`PIN input, ${pinValue.length} of ${activeDotsCount} digits entered`}
          >
            {Array.from({ length: activeDotsCount }).map((_, idx) => {
              const filled = idx < pinValue.length;
              return (
                <div
                  key={idx}
                  className={`w-4 h-4 rounded-full border transition-all duration-150 ${
                    filled
                      ? 'bg-[#fb7185] border-[#fda4af] scale-110 shadow-[0_0_14px_rgba(251,113,133,0.75)]'
                      : 'bg-white/5 border-white/30'
                  }`}
                />
              );
            })}
          </div>

          {/* Error or Cooldown Status */}
          <div className="min-h-[24px] mb-5 text-center">
            {cooldownSeconds > 0 ? (
              <p className="text-xs font-medium text-[#fda4af]">
                Too many incorrect attempts. Locked for {cooldownSeconds}s.
              </p>
            ) : errorMessage ? (
              <p className="text-xs font-medium text-[#fda4af]">{errorMessage}</p>
            ) : null}
          </div>

          {/* Tactile Number Keypad */}
          <div className="grid grid-cols-3 gap-3 mb-5">
            {KEYPAD_DIGITS.map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={submitting || cooldownSeconds > 0}
                onClick={() => handleDigitPress(digit)}
                className="h-14 rounded-2xl bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/10 text-xl font-medium text-white transition-all disabled:opacity-40 cursor-pointer"
              >
                {digit}
              </button>
            ))}

            <button
              type="button"
              disabled={submitting}
              onClick={handleClear}
              className="h-14 rounded-2xl bg-white/[0.04] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-white/80 transition-all cursor-pointer"
            >
              Clear
            </button>

            <button
              type="button"
              disabled={submitting || cooldownSeconds > 0}
              onClick={() => handleDigitPress('0')}
              className="h-14 rounded-2xl bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/10 text-xl font-medium text-white transition-all disabled:opacity-40 cursor-pointer"
            >
              0
            </button>

            <button
              type="button"
              disabled={submitting || pinValue.length === 0}
              onClick={handleBackspace}
              aria-label="Delete last digit"
              className="h-14 rounded-2xl bg-white/[0.04] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-white/80 transition-all disabled:opacity-40 cursor-pointer"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>

          {/* Unlock / Confirm Button */}
          <button
            type="button"
            disabled={submitting || cooldownSeconds > 0 || pinValue.length < selectedLength}
            onClick={() => void submitPin(pinValue)}
            className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-[#e11d48] to-[#be185d] hover:from-[#f43f5e] hover:to-[#db2777] disabled:opacity-45 text-white text-sm font-semibold shadow-lg shadow-[#e11d48]/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSetupMode ? (
              <>
                <Lock className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Saving PIN...'
                    : setupStage === 'enter'
                      ? 'Continue'
                      : 'Save & Unlock Studio'}
                </span>
              </>
            ) : (
              <>
                <Unlock className="w-4 h-4" />
                <span>{submitting ? 'Verifying...' : 'Unlock Studio'}</span>
              </>
            )}
          </button>
        </div>

        {/* Public Recipient Escape Hatch (No PIN required for published links) */}
        <div className="w-full text-center space-y-3">
          {!showPublicLinkForm ? (
            <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-white/65">
              <button
                type="button"
                onClick={() => setShowPublicLinkForm(true)}
                className="hover:text-white underline underline-offset-4 cursor-pointer"
              >
                Opening a shared Surprise link?
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onOpenPublicSlug('elena-and-julian')}
                className="hover:text-white underline underline-offset-4 cursor-pointer"
              >
                View Public Demo
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleOpenPublicSubmit}
              className="rounded-2xl bg-white/[0.07] border border-white/15 backdrop-blur-md p-3 flex items-center gap-2"
            >
              <input
                type="text"
                value={publicCodeInput}
                onChange={(e) => setPublicCodeInput(e.target.value)}
                placeholder="Paste surprise code or link"
                className="flex-1 bg-transparent px-3 py-1.5 text-xs text-white placeholder:text-white/45 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-xl bg-white text-[#1f0b33] text-xs font-semibold cursor-pointer"
              >
                Open
              </button>
              <button
                type="button"
                onClick={() => setShowPublicLinkForm(false)}
                className="px-2 py-1.5 text-xs text-white/65 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
