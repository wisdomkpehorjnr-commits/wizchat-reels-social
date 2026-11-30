import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import Logo from '@/components/Logo';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Eye, EyeOff, Mail, Lock, User, CheckCircle2, XCircle,
  ArrowRight, ChevronLeft, MessageCircle, Clapperboard, Users,
} from 'lucide-react';
import OfflineScreen from '@/components/OfflineScreen';

type Screen = 'welcome' | 'login' | 'signup';

const WELCOME_SEEN_KEY = 'wizchat_welcome_done';

// Rounded font for the whole sign-in experience (Nunito has fully rounded letter ends).
// ui-rounded gives a rounded look on Apple devices while the web font is loading or offline.
const ROUNDED_FONT = "'Nunito', ui-rounded, 'SF Pro Rounded', 'Varela Round', system-ui, sans-serif";
const FONT_LINK_ID = 'wizchat-auth-font-v3';
const FONT_URL = 'https://fonts.googleapis.com/css2?family=Nunito:wght@500;600;700;800;900&display=swap';

// "Welcome to WizChat" title only: the heaviest weight (Black, 900) of a font with fully rounded
// letter ends, with tight spacing, to get a bold, smooth wordmark look.
const TITLE_FONT = "'Nunito', ui-rounded, 'SF Pro Rounded', 'Varela Round', system-ui, sans-serif";
const TITLE_STYLE = { fontFamily: TITLE_FONT, fontWeight: 900, letterSpacing: '-0.03em' } as React.CSSProperties;

// Wavy right edge for the brand panel on tablets and desktops (a mask, so the page behind shows through).
const WAVE_TILE = encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='56' height='280' viewBox='0 0 56 280'>" +
  "<path d='M0 0H28C52 35 52 105 28 140C4 175 4 245 28 280H0Z' fill='black'/></svg>"
);
const WAVE_MASK_IMAGE = `linear-gradient(#000,#000), url("data:image/svg+xml,${WAVE_TILE}")`;
const waveEdgeStyle = {
  WebkitMaskImage: WAVE_MASK_IMAGE,
  maskImage: WAVE_MASK_IMAGE,
  WebkitMaskSize: 'calc(100% - 55px) 100%, 56px 280px',
  maskSize: 'calc(100% - 55px) 100%, 56px 280px',
  WebkitMaskPosition: 'left top, right top',
  maskPosition: 'left top, right top',
  WebkitMaskRepeat: 'no-repeat, repeat-y',
  maskRepeat: 'no-repeat, repeat-y',
} as React.CSSProperties;

// Password strength calculator (grey to green)
const getPasswordStrength = (pwd: string): { score: number; label: string; bar: string; text: string } => {
  if (!pwd) return { score: 0, label: '', bar: '', text: '' };
  let score = 0;
  if (pwd.length >= 8) score++;
  if (pwd.length >= 12) score++;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
  if (/\d/.test(pwd)) score++;
  if (/[^A-Za-z0-9]/.test(pwd)) score++;

  if (score <= 2) return { score, label: 'Weak', bar: 'bg-muted-foreground/50', text: 'text-muted-foreground' };
  if (score <= 3) return { score, label: 'Fair', bar: 'bg-primary/40', text: 'text-primary/80' };
  if (score <= 4) return { score, label: 'Good', bar: 'bg-primary/70', text: 'text-primary' };
  return { score, label: 'Strong', bar: 'bg-primary', text: 'text-primary' };
};

// Soft green shapes behind the glass cards (theme aware: they follow the primary colour)
const Backdrop = () => (
  <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
    <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-gradient-to-br from-primary/35 to-primary/5 blur-2xl" />
    <div className="absolute -right-32 top-1/4 h-96 w-96 rounded-[45%] bg-gradient-to-bl from-primary/25 to-transparent blur-2xl" />
    <div className="absolute -bottom-36 left-1/4 h-96 w-96 rounded-full bg-gradient-to-tr from-primary/30 to-primary/5 blur-2xl" />
  </div>
);

// Shared styles. Headings and bold text use a theme-aware grey (light grey/white in dark themes).
const headingText = 'text-foreground/70';
const glassCard =
  'rounded-[2rem] border border-border/50 bg-card/55 p-5 shadow-xl backdrop-blur-2xl sm:p-6';
const primaryButton =
  'flex h-12 w-full items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground shadow-lg shadow-primary/25 transition-colors hover:bg-primary/90 active:scale-[0.99] disabled:opacity-50';
const glassButton =
  'flex h-12 w-full items-center justify-center gap-3 rounded-full border border-border bg-background/60 text-sm font-semibold text-foreground/80 backdrop-blur-xl transition-colors hover:bg-accent disabled:opacity-50';
const backButton =
  'flex h-10 w-10 items-center justify-center rounded-full border border-border/50 bg-card/60 text-foreground/70 backdrop-blur-xl transition-colors hover:bg-accent';

interface GlassFieldProps {
  id: string;
  label: string;
  icon: React.ReactNode;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  disabled?: boolean;
  trailing?: React.ReactNode;
  state?: 'neutral' | 'valid' | 'invalid';
}

// Pill-shaped glass input
const GlassField = ({
  id, label, icon, placeholder, value, onChange, type = 'text',
  autoComplete, disabled, trailing, state = 'neutral',
}: GlassFieldProps) => {
  const ring =
    state === 'valid'
      ? 'border-primary/50 focus-within:ring-primary/25'
      : state === 'invalid'
      ? 'border-destructive/40 focus-within:ring-destructive/20'
      : 'border-border focus-within:border-primary focus-within:ring-primary/20';
  const iconColor = state === 'valid' ? 'text-primary' : state === 'invalid' ? 'text-destructive' : 'text-muted-foreground';

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className={`ml-4 text-sm font-semibold ${headingText}`}>{label}</Label>
      <div className={`flex h-12 items-center gap-2.5 rounded-full border bg-background/60 px-4 backdrop-blur-xl transition-colors focus-within:ring-2 ${ring}`}>
        <span className={`flex-shrink-0 ${iconColor}`}>{icon}</span>
        <input
          id={id}
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          disabled={disabled}
          className="h-full min-w-0 flex-1 bg-transparent text-sm text-foreground/80 outline-none placeholder:text-muted-foreground disabled:opacity-60"
        />
        {trailing}
      </div>
    </div>
  );
};

const GoogleIcon = () => (
  <svg className="h-5 w-5" viewBox="0 0 24 24">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
);

const features = [
  { icon: MessageCircle, title: 'Chat in real time', text: 'Private and group chats with friends' },
  { icon: Clapperboard, title: 'Watch and share reels', text: 'Short videos from people you follow' },
  { icon: Users, title: 'Join topic rooms', text: 'Talk about the things you love' },
];

// Logo, name, tagline and feature list. Shown inside the welcome screen on phones,
// and as the left panel on tablets and desktops.
const BrandContent = () => (
  <div className="flex w-full flex-col items-center text-center">
    <div className="rounded-full border border-border/50 bg-card/60 p-2.5 shadow-xl backdrop-blur-2xl">
      <Logo size="xl" className="!h-20 !w-20" />
    </div>
    <h2
      className={`mt-6 text-3xl leading-tight md:text-4xl ${headingText}`}
      style={TITLE_STYLE}
    >
      Welcome to WizChat
    </h2>
    <p className="mt-2 text-sm font-semibold text-muted-foreground md:text-base">Connect. Share. Discover.</p>

    <div className={`${glassCard} mt-8 w-full space-y-4 text-left`}>
      {features.map(({ icon: Icon, title, text }) => (
        <div key={title} className="flex items-center gap-3">
          <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className={`text-sm font-bold ${headingText}`}>{title}</p>
            <p className="text-xs text-muted-foreground">{text}</p>
          </div>
        </div>
      ))}
    </div>
  </div>
);

const stepMotion = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.3 },
};

const Login = () => {
  const { user, login, signUp, loginWithGoogle, loading } = useAuth();
  const { toast } = useToast();
  const [screen, setScreen] = useState<Screen>(() => {
    try { return sessionStorage.getItem(WELCOME_SEEN_KEY) ? 'login' : 'welcome'; } catch { return 'welcome'; }
  });
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const on = () => setIsOffline(false);
    const off = () => setIsOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  // Load the rounded font once
  useEffect(() => {
    if (document.getElementById(FONT_LINK_ID)) return;
    const link = document.createElement('link');
    link.id = FONT_LINK_ID;
    link.rel = 'stylesheet';
    link.href = FONT_URL;
    document.head.appendChild(link);
  }, []);

  if (user && !loading) return <Navigate to="/" replace />;
  if (isOffline) return <OfflineScreen />;

  const passwordStrength = getPasswordStrength(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  const goNext = () => {
    try { sessionStorage.setItem(WELCOME_SEEN_KEY, '1'); } catch {}
    setScreen('login');
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast({ title: "Missing information", description: "Please fill in all fields.", variant: "destructive" });
      return;
    }
    setIsLoggingIn(true);
    try {
      await login(email, password);
      toast({ title: "Welcome back!", description: "You've successfully signed in." });
    } catch (error: any) {
      toast({ title: "Login failed", description: error.message || "Please check your credentials.", variant: "destructive" });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleEmailSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password || !confirmPassword) {
      toast({ title: "Missing information", description: "Please fill in all fields.", variant: "destructive" });
      return;
    }
    if (password !== confirmPassword) {
      toast({ title: "Password mismatch", description: "Passwords do not match.", variant: "destructive" });
      return;
    }
    setIsLoggingIn(true);
    try {
      await signUp(email, password, name || undefined);
      toast({ title: "Account created!", description: "Please check your email to verify your account." });
    } catch (error: any) {
      toast({ title: "Sign up failed", description: error.message || "Please try again.", variant: "destructive" });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    try {
      await loginWithGoogle();
    } catch (error: any) {
      toast({ title: "Google login failed", description: error.message || "Please try again.", variant: "destructive" });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleForgotPassword = () => {
    toast({ title: "Password reset", description: "Password reset is coming soon. Please contact support if you're locked out." });
  };

  const eyeButton = (shown: boolean, toggle: () => void, label: string) => (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      className="flex-shrink-0 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  );

  const spinner = (text: string) => (
    <span className="flex items-center gap-2">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary-foreground/40 border-t-primary-foreground" />
      {text}
    </span>
  );

  const nextButton = (
    <button type="button" onClick={goNext} className={primaryButton}>
      <span className="flex items-center gap-2">
        Next
        <ArrowRight className="h-4 w-4" />
      </span>
    </button>
  );

  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-background" style={{ fontFamily: ROUNDED_FONT }}>
      <Backdrop />

      {/* Full-width layout: one column on phones, brand panel + form panel on tablets and desktops */}
      <div className="relative z-10 grid min-h-[100dvh] w-full md:grid-cols-[2fr_3fr] lg:grid-cols-2">
        {/* Brand panel (tablet & desktop) with a wavy right edge */}
        <aside className="relative hidden bg-gradient-to-b from-primary/30 to-primary/15 md:block" style={waveEdgeStyle}>
          <div className="sticky top-0 flex h-[100dvh] items-center justify-center px-8 lg:px-14">
            <div className="w-full max-w-lg">
              <BrandContent />
            </div>
          </div>
        </aside>

        {/* Main panel */}
        <main className="flex min-h-[100dvh] w-full flex-col px-6 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))] md:px-10 md:py-10 lg:px-14 xl:px-20">
          <AnimatePresence mode="wait">
            {/* ---------- Welcome ---------- */}
            {screen === 'welcome' && (
              <motion.div key="welcome" {...stepMotion} className="flex flex-1 flex-col xl:mx-auto xl:w-full xl:max-w-2xl">
                {/* Phones */}
                <div className="flex flex-1 flex-col justify-between md:hidden">
                  <div className="flex flex-1 items-center py-8">
                    <BrandContent />
                  </div>
                  {nextButton}
                </div>

                {/* Tablets & desktops */}
                <div className="hidden flex-1 flex-col justify-center md:flex">
                  <h1 className={`text-4xl font-extrabold tracking-tight ${headingText}`}>Get started</h1>
                  <p className="mt-2 text-base text-muted-foreground">Sign in or create an account to join the conversation.</p>
                  <div className="mt-8">{nextButton}</div>
                </div>
              </motion.div>
            )}

            {/* ---------- Sign in ---------- */}
            {screen === 'login' && (
              <motion.div key="login" {...stepMotion} className="flex flex-1 flex-col md:justify-center xl:mx-auto xl:w-full xl:max-w-2xl">
                <div className="flex items-center justify-between">
                  <button type="button" onClick={() => setScreen('welcome')} aria-label="Back to welcome" className={backButton}>
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <Logo size="md" className="!h-10 !w-10 border border-border/50 md:hidden" />
                </div>

                <div className="mt-8">
                  <h1 className={`text-3xl font-extrabold tracking-tight md:text-4xl ${headingText}`}>Welcome back</h1>
                  <p className="mt-1 text-sm text-muted-foreground md:text-base">Sign in to continue to your account</p>
                </div>

                <div className={`${glassCard} mt-6`}>
                  <form onSubmit={handleEmailLogin} className="space-y-4">
                    <GlassField
                      id="email"
                      label="Email"
                      type="email"
                      autoComplete="email"
                      icon={<Mail className="h-4 w-4" />}
                      placeholder="name@example.com"
                      value={email}
                      onChange={setEmail}
                      disabled={isLoggingIn}
                    />
                    <div>
                      <GlassField
                        id="password"
                        label="Password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        icon={<Lock className="h-4 w-4" />}
                        placeholder="Enter your password"
                        value={password}
                        onChange={setPassword}
                        disabled={isLoggingIn}
                        trailing={eyeButton(showPassword, () => setShowPassword(!showPassword), showPassword ? 'Hide password' : 'Show password')}
                      />
                      <div className="mt-2 flex justify-end pr-3">
                        <button type="button" onClick={handleForgotPassword} className="text-xs font-bold text-primary hover:underline">
                          Forgot password?
                        </button>
                      </div>
                    </div>

                    <button type="submit" disabled={isLoggingIn || !email || !password} className={primaryButton}>
                      {isLoggingIn ? spinner('Signing in...') : (
                        <span className="flex items-center gap-2">
                          Sign In
                          <ArrowRight className="h-4 w-4" />
                        </span>
                      )}
                    </button>
                  </form>

                  <div className="my-5 flex items-center gap-3">
                    <span className="h-px flex-1 bg-border" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">or continue with</span>
                    <span className="h-px flex-1 bg-border" />
                  </div>

                  <button type="button" onClick={handleGoogleLogin} disabled={isLoggingIn} className={glassButton}>
                    <GoogleIcon />
                    Google
                  </button>
                </div>

                <p className="mt-auto pt-8 text-center text-sm text-muted-foreground md:mt-6 md:pt-0">
                  Don't have an account?{' '}
                  <button type="button" onClick={() => setScreen('signup')} className="font-bold text-primary hover:underline">
                    Create account
                  </button>
                </p>
              </motion.div>
            )}

            {/* ---------- Sign up ---------- */}
            {screen === 'signup' && (
              <motion.div key="signup" {...stepMotion} className="flex flex-1 flex-col md:justify-center xl:mx-auto xl:w-full xl:max-w-2xl">
                <div className="flex items-center justify-between">
                  <button type="button" onClick={() => setScreen('login')} aria-label="Back to sign in" className={backButton}>
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <Logo size="md" className="!h-10 !w-10 border border-border/50 md:hidden" />
                </div>

                <div className="mt-8">
                  <h1 className={`text-3xl font-extrabold tracking-tight md:text-4xl ${headingText}`}>Create account</h1>
                  <p className="mt-1 text-sm text-muted-foreground md:text-base">Join WizChat to connect with friends</p>
                </div>

                <div className={`${glassCard} mt-6`}>
                  <form onSubmit={handleEmailSignUp} className="space-y-4">
                    <GlassField
                      id="signup-name"
                      label="Name"
                      autoComplete="name"
                      icon={<User className="h-4 w-4" />}
                      placeholder="Your name (optional)"
                      value={name}
                      onChange={setName}
                      disabled={isLoggingIn}
                    />
                    <GlassField
                      id="signup-email"
                      label="Email"
                      type="email"
                      autoComplete="email"
                      icon={<Mail className="h-4 w-4" />}
                      placeholder="name@example.com"
                      value={email}
                      onChange={setEmail}
                      disabled={isLoggingIn}
                    />
                    <div>
                      <GlassField
                        id="signup-password"
                        label="Password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        icon={<Lock className="h-4 w-4" />}
                        placeholder="Create a strong password"
                        value={password}
                        onChange={setPassword}
                        disabled={isLoggingIn}
                        trailing={eyeButton(showPassword, () => setShowPassword(!showPassword), showPassword ? 'Hide password' : 'Show password')}
                      />
                      {password.length > 0 && (
                        <div className="space-y-1.5 px-3 pt-2">
                          <div className="flex h-1.5 gap-1.5">
                            {[1, 2, 3, 4, 5].map((i) => (
                              <div
                                key={i}
                                className={`flex-1 rounded-full transition-colors duration-300 ${i <= passwordStrength.score ? passwordStrength.bar : 'bg-muted'}`}
                              />
                            ))}
                          </div>
                          <p className={`text-xs font-semibold ${passwordStrength.text}`}>{passwordStrength.label}</p>
                        </div>
                      )}
                    </div>
                    <GlassField
                      id="confirm-password"
                      label="Confirm Password"
                      type={showConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      icon={<Lock className="h-4 w-4" />}
                      placeholder="Confirm your password"
                      value={confirmPassword}
                      onChange={setConfirmPassword}
                      disabled={isLoggingIn}
                      state={confirmPassword.length === 0 ? 'neutral' : passwordsMatch ? 'valid' : 'invalid'}
                      trailing={
                        <span className="flex items-center gap-1">
                          {confirmPassword.length > 0 && (
                            <span className={passwordsMatch ? 'text-primary' : 'text-destructive'}>
                              {passwordsMatch ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                            </span>
                          )}
                          {eyeButton(showConfirm, () => setShowConfirm(!showConfirm), showConfirm ? 'Hide password' : 'Show password')}
                        </span>
                      }
                    />

                    <button
                      type="submit"
                      disabled={isLoggingIn || !email || !password || !confirmPassword || !passwordsMatch}
                      className={primaryButton}
                    >
                      {isLoggingIn ? spinner('Creating account...') : 'Create Account'}
                    </button>
                  </form>

                  <div className="my-5 flex items-center gap-3">
                    <span className="h-px flex-1 bg-border" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">or sign up with</span>
                    <span className="h-px flex-1 bg-border" />
                  </div>

                  <button type="button" onClick={handleGoogleLogin} disabled={isLoggingIn} className={glassButton}>
                    <GoogleIcon />
                    Google
                  </button>
                </div>

                <p className="mt-auto pt-8 text-center text-sm text-muted-foreground md:mt-6 md:pt-0">
                  Already have an account?{' '}
                  <button type="button" onClick={() => setScreen('login')} className="font-bold text-primary hover:underline">
                    Sign in
                  </button>
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
};

export default Login;
