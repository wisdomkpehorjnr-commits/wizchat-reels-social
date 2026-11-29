
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import Logo from '@/components/Logo';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Eye,
  EyeOff,
  Mail,
  Lock,
  User,
  CheckCircle2,
  XCircle,
  ArrowRight,
  ChevronLeft,
  MessageCircle,
  UsersRound,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import OfflineScreen from '@/components/OfflineScreen';

type Screen = 'welcome' | 'login' | 'signup';

const getPasswordStrength = (pwd: string) => {
  if (!pwd) return { score: 0, label: '' };

  let score = 0;
  if (pwd.length >= 8) score++;
  if (pwd.length >= 12) score++;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
  if (/\d/.test(pwd)) score++;
  if (/[^A-Za-z0-9]/.test(pwd)) score++;

  if (score <= 2) return { score, label: 'Weak password' };
  if (score <= 3) return { score, label: 'Fair password' };
  if (score <= 4) return { score, label: 'Good password' };
  return { score, label: 'Strong password' };
};

const GoogleIcon = () => (
  <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

const Login = () => {
  const { user, login, signUp, loginWithGoogle, loading } = useAuth();
  const { toast } = useToast();

  const [screen, setScreen] = useState<Screen>('welcome');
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

  if (user && !loading) return <Navigate to="/" replace />;
  if (isOffline) return <OfflineScreen />;

  const passwordStrength = getPasswordStrength(password);
  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email || !password) {
      toast({
        title: 'Missing information',
        description: 'Please fill in all fields.',
        variant: 'destructive',
      });
      return;
    }

    setIsLoggingIn(true);

    try {
      await login(email, password);
      toast({
        title: 'Welcome back!',
        description: "You've successfully signed in.",
      });
    } catch (error: any) {
      toast({
        title: 'Login failed',
        description: error.message || 'Please check your credentials.',
        variant: 'destructive',
      });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleEmailSignUp = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email || !password || !confirmPassword) {
      toast({
        title: 'Missing information',
        description: 'Please fill in all fields.',
        variant: 'destructive',
      });
      return;
    }

    if (password !== confirmPassword) {
      toast({
        title: 'Password mismatch',
        description: 'Passwords do not match.',
        variant: 'destructive',
      });
      return;
    }

    setIsLoggingIn(true);

    try {
      await signUp(email, password, name || undefined);
      toast({
        title: 'Account created!',
        description: 'Please check your email to verify your account.',
      });
    } catch (error: any) {
      toast({
        title: 'Sign up failed',
        description: error.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);

    try {
      await loginWithGoogle();
    } catch (error: any) {
      toast({
        title: 'Google login failed',
        description: error.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const openAuth = (nextScreen: 'login' | 'signup') => {
    setScreen(nextScreen);
    setShowPassword(false);
    setShowConfirm(false);
  };

  const inputShell =
    'relative flex items-center rounded-full border border-border/70 bg-background/65 backdrop-blur-xl transition-all duration-300 focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/10';

  const inputClass =
    'h-12 rounded-full border-0 bg-transparent pl-11 pr-11 text-primary shadow-none placeholder:text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0';

  const primaryButton =
    'h-13 w-full rounded-full bg-primary text-primary-foreground font-semibold shadow-lg shadow-primary/20 transition-all duration-300 hover:scale-[1.015] hover:shadow-xl hover:shadow-primary/25 active:scale-[0.985] disabled:scale-100 disabled:opacity-50';

  return (
    <div className="relative min-h-[100svh] overflow-x-hidden bg-background text-foreground">
      {/* Soft theme-aware green atmosphere */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-32 -top-32 h-80 w-80 rounded-full bg-primary/15 blur-[90px]" />
        <div className="absolute -bottom-40 -right-32 h-96 w-96 rounded-full bg-primary/15 blur-[100px]" />
        <div className="absolute left-1/2 top-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/5 blur-[100px]" />
      </div>

      <div className="relative z-10 flex min-h-[100svh] items-center justify-center px-4 py-7 sm:px-6">
        <div className="w-full max-w-md">
          <AnimatePresence mode="wait">
            {/* WELCOME SCREEN */}
            {screen === 'welcome' && (
              <motion.section
                key="welcome"
                initial={{ opacity: 0, y: 22, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -15, scale: 0.98 }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
                className="relative overflow-hidden rounded-[2.5rem] border border-border/60 bg-card/55 p-7 shadow-2xl shadow-primary/10 backdrop-blur-2xl sm:p-9"
              >
                {/* Glass decorations */}
                <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full border border-primary/15 bg-primary/10 blur-[1px]" />
                <div className="pointer-events-none absolute -bottom-24 -left-20 h-64 w-64 rounded-full border border-primary/15 bg-primary/10" />

                <div className="relative z-10 flex min-h-[590px] flex-col items-center text-center sm:min-h-[620px]">
                  <div className="flex items-center gap-3">
                    <Logo size="lg" className="shadow-lg shadow-primary/15 ring-4 ring-primary/10" />
                    <div className="text-left">
                      <p className="text-xl font-extrabold tracking-tight text-primary">
                        WizChat
                      </p>
                      <p className="text-xs font-medium tracking-wide text-muted-foreground">
                        CONNECT. SHARE. DISCOVER.
                      </p>
                    </div>
                  </div>

                  <div className="mt-12 flex w-full flex-1 flex-col items-center justify-center">
                    <motion.div
                      initial={{ opacity: 0, scale: 0.8, rotate: -8 }}
                      animate={{ opacity: 1, scale: 1, rotate: 0 }}
                      transition={{
                        delay: 0.15,
                        duration: 0.65,
                        type: 'spring',
                        stiffness: 130,
                      }}
                      className="relative mb-9 flex h-48 w-48 items-center justify-center"
                    >
                      <div className="absolute inset-3 rounded-full bg-primary/15 blur-2xl" />
                      <div className="absolute inset-1 rounded-full border border-primary/20 bg-primary/5 backdrop-blur-xl" />

                      <div className="absolute left-0 top-7 flex h-16 w-16 items-center justify-center rounded-[1.5rem] border border-border/60 bg-card/80 text-primary shadow-xl shadow-primary/10 backdrop-blur-xl">
                        <UsersRound className="h-7 w-7" />
                      </div>

                      <div className="absolute bottom-5 right-0 flex h-16 w-16 items-center justify-center rounded-[1.5rem] border border-border/60 bg-card/80 text-primary shadow-xl shadow-primary/10 backdrop-blur-xl">
                        <Sparkles className="h-7 w-7" />
                      </div>

                      <div className="relative flex h-28 w-28 items-center justify-center rounded-[2.3rem] border border-primary/20 bg-primary/10 text-primary shadow-2xl shadow-primary/15 backdrop-blur-2xl">
                        <MessageCircle className="h-14 w-14" strokeWidth={1.7} />
                        <span className="absolute -right-2 -top-2 flex h-9 w-9 items-center justify-center rounded-full border-4 border-background bg-primary text-primary-foreground">
                          <Sparkles className="h-4 w-4" />
                        </span>
                      </div>
                    </motion.div>

                    <motion.div
                      initial={{ opacity: 0, y: 15 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.25, duration: 0.45 }}
                    >
                      <p className="mb-3 text-xs font-bold uppercase tracking-[0.22em] text-primary">
                        Your people. Your space.
                      </p>

                      <h1 className="text-4xl font-extrabold leading-[1.12] tracking-tight text-primary sm:text-5xl">
                        Welcome to
                        <br />
                        WizChat
                      </h1>

                      <p className="mx-auto mt-5 max-w-xs text-sm leading-7 text-muted-foreground sm:text-base">
                        Connect with friends, share your moments and discover
                        conversations that matter.
                      </p>
                    </motion.div>

                    <div className="mt-9 flex items-center gap-2">
                      <span className="h-2 w-7 rounded-full bg-primary" />
                      <span className="h-2 w-2 rounded-full bg-primary/20" />
                      <span className="h-2 w-2 rounded-full bg-primary/20" />
                    </div>
                  </div>

                  <div className="mt-8 w-full space-y-4">
                    <Button
                      type="button"
                      onClick={() => openAuth('login')}
                      className={primaryButton}
                    >
                      Get started
                      <ArrowRight className="ml-2 h-5 w-5" />
                    </Button>

                    <button
                      type="button"
                      onClick={() => openAuth('signup')}
                      className="w-full rounded-full py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/5"
                    >
                      New to WizChat? Create an account
                    </button>
                  </div>
                </div>
              </motion.section>
            )}

            {/* AUTHENTICATION SCREEN */}
            {(screen === 'login' || screen === 'signup') && (
              <motion.section
                key={screen}
                initial={{ opacity: 0, y: 22, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -15, scale: 0.98 }}
                transition={{ duration: 0.3, ease: 'easeOut' }}
                className="relative overflow-hidden rounded-[2.5rem] border border-border/60 bg-card/60 p-6 shadow-2xl shadow-primary/10 backdrop-blur-2xl sm:p-9"
              >
                {/* Decorative glass shapes */}
                <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full border border-primary/15 bg-primary/10" />
                <div className="pointer-events-none absolute -bottom-28 -left-20 h-64 w-64 rounded-full border border-primary/15 bg-primary/10" />

                <div className="relative z-10">
                  <button
                    type="button"
                    onClick={() => setScreen('welcome')}
                    disabled={isLoggingIn}
                    aria-label="Back to welcome"
                    className="mb-7 flex h-11 w-11 items-center justify-center rounded-full border border-border/70 bg-background/60 text-primary shadow-sm backdrop-blur-xl transition-all hover:scale-105 hover:bg-primary/10 disabled:opacity-50"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>

                  <div className="mb-8 flex flex-col items-center text-center">
                    <Logo
                      size="xl"
                      className="mb-4 shadow-xl shadow-primary/15 ring-4 ring-primary/10"
                    />

                    <p className="text-lg font-extrabold tracking-tight text-primary">
                      WizChat
                    </p>

                    <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-primary">
                      {screen === 'login' ? 'Welcome back' : 'Create account'}
                    </h1>

                    <p className="mt-2 max-w-xs text-sm leading-6 text-muted-foreground">
                      {screen === 'login'
                        ? 'Sign in and pick up where your conversations left off.'
                        : 'Join the community and start connecting with your people.'}
                    </p>
                  </div>

                  {screen === 'login' ? (
                    <form onSubmit={handleEmailLogin} className="space-y-5">
                      <div className="space-y-2">
                        <Label
                          htmlFor="email"
                          className="ml-1 text-sm font-semibold text-muted-foreground"
                        >
                          Email address
                        </Label>

                        <div className={inputShell}>
                          <Mail className="absolute left-4 h-5 w-5 text-primary/70" />
                          <Input
                            id="email"
                            type="email"
                            autoComplete="email"
                            placeholder="name@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            disabled={isLoggingIn}
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="ml-1 flex items-center justify-between">
                          <Label
                            htmlFor="password"
                            className="text-sm font-semibold text-muted-foreground"
                          >
                            Password
                          </Label>

                          <button
                            type="button"
                            className="text-xs font-semibold text-primary transition-opacity hover:opacity-70"
                          >
                            Forgot password?
                          </button>
                        </div>

                        <div className={inputShell}>
                          <Lock className="absolute left-4 h-5 w-5 text-primary/70" />

                          <Input
                            id="password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            placeholder="Enter your password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            disabled={isLoggingIn}
                            className={inputClass}
                          />

                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-4 text-muted-foreground transition-colors hover:text-primary"
                          >
                            {showPassword ? (
                              <EyeOff className="h-5 w-5" />
                            ) : (
                              <Eye className="h-5 w-5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <Button
                        type="submit"
                        disabled={isLoggingIn || !email || !password}
                        className={primaryButton}
                      >
                        {isLoggingIn ? (
                          <>
                            <span className="mr-2 h-5 w-5 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
                            Signing in...
                          </>
                        ) : (
                          <>
                            Sign in
                            <ArrowRight className="ml-2 h-5 w-5" />
                          </>
                        )}
                      </Button>
                    </form>
                  ) : (
                    <form onSubmit={handleEmailSignUp} className="space-y-4">
                      <div className="space-y-2">
                        <Label
                          htmlFor="signup-name"
                          className="ml-1 text-sm font-semibold text-muted-foreground"
                        >
                          Full name
                        </Label>

                        <div className={inputShell}>
                          <User className="absolute left-4 h-5 w-5 text-primary/70" />
                          <Input
                            id="signup-name"
                            type="text"
                            autoComplete="name"
                            placeholder="Your name (optional)"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            disabled={isLoggingIn}
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label
                          htmlFor="signup-email"
                          className="ml-1 text-sm font-semibold text-muted-foreground"
                        >
                          Email address
                        </Label>

                        <div className={inputShell}>
                          <Mail className="absolute left-4 h-5 w-5 text-primary/70" />
                          <Input
                            id="signup-email"
                            type="email"
                            autoComplete="email"
                            placeholder="name@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            disabled={isLoggingIn}
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label
                          htmlFor="signup-password"
                          className="ml-1 text-sm font-semibold text-muted-foreground"
                        >
                          Password
                        </Label>

                        <div className={inputShell}>
                          <Lock className="absolute left-4 h-5 w-5 text-primary/70" />

                          <Input
                            id="signup-password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            placeholder="Create a password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            disabled={isLoggingIn}
                            className={inputClass}
                          />

                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-4 text-muted-foreground transition-colors hover:text-primary"
                          >
                            {showPassword ? (
                              <EyeOff className="h-5 w-5" />
                            ) : (
                              <Eye className="h-5 w-5" />
                            )}
                          </button>
                        </div>

                        {password.length > 0 && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            className="space-y-2 px-1 pt-1"
                          >
                            <div className="flex h-1.5 gap-1.5">
                              {[1, 2, 3, 4, 5].map((i) => (
                                <div
                                  key={i}
                                  className={`flex-1 rounded-full transition-colors ${
                                    i <= passwordStrength.score
                                      ? 'bg-primary'
                                      : 'bg-muted'
                                  }`}
                                />
                              ))}
                            </div>

                            <p className="text-xs font-semibold text-primary">
                              {passwordStrength.label}
                            </p>
                          </motion.div>
                        )}
                      </div>

                      <div className="space-y-2">
                        <Label
                          htmlFor="confirm-password"
                          className="ml-1 text-sm font-semibold text-muted-foreground"
                        >
                          Confirm password
                        </Label>

                        <div
                          className={`${inputShell} ${
                            confirmPassword.length > 0 && passwordsMatch
                              ? 'border-primary/60'
                              : ''
                          }`}
                        >
                          <ShieldCheck className="absolute left-4 h-5 w-5 text-primary/70" />

                          <Input
                            id="confirm-password"
                            type={showConfirm ? 'text' : 'password'}
                            autoComplete="new-password"
                            placeholder="Enter your password again"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            disabled={isLoggingIn}
                            className={inputClass}
                          />

                          <div className="absolute right-4 flex items-center gap-2">
                            {confirmPassword.length > 0 && (
                              <span className="text-primary">
                                {passwordsMatch ? (
                                  <CheckCircle2 className="h-4 w-4" />
                                ) : (
                                  <XCircle className="h-4 w-4 text-muted-foreground" />
                                )}
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => setShowConfirm(!showConfirm)}
                              aria-label={showConfirm ? 'Hide password' : 'Show password'}
                              className="text-muted-foreground transition-colors hover:text-primary"
                            >
                              {showConfirm ? (
                                <EyeOff className="h-5 w-5" />
                              ) : (
                                <Eye className="h-5 w-5" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      <Button
                        type="submit"
                        disabled={
                          isLoggingIn ||
                          !email ||
                          !password ||
                          !confirmPassword ||
                          !passwordsMatch
                        }
                        className={primaryButton}
                      >
                        {isLoggingIn ? (
                          <>
                            <span className="mr-2 h-5 w-5 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
                            Creating account...
                          </>
                        ) : (
                          <>
                            Create account
                            <ArrowRight className="ml-2 h-5 w-5" />
                          </>
                        )}
                      </Button>
                    </form>
                  )}

                  {/* Social sign-in */}
                  <div className="relative my-7 flex items-center">
                    <div className="h-px flex-1 bg-border" />
                    <span className="px-4 text-xs font-semibold text-muted-foreground">
                      OR CONTINUE WITH
                    </span>
                    <div className="h-px flex-1 bg-border" />
                  </div>

                  <Button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={isLoggingIn}
                    variant="outline"
                    className="h-12 w-full rounded-full border-border/70 bg-background/50 font-semibold text-primary shadow-sm backdrop-blur-xl transition-all hover:border-primary/40 hover:bg-primary/5"
                  >
                    <GoogleIcon />
                    <span className="ml-3">Continue with Google</span>
                  </Button>

                  {/* Switch between login and signup */}
                  <div className="mt-7 rounded-full border border-border/60 bg-background/40 px-4 py-4 text-center backdrop-blur-xl">
                    <p className="text-sm text-muted-foreground">
                      {screen === 'login'
                        ? "Don't have an account?"
                        : 'Already have an account?'}{' '}
                      <button
                        type="button"
                        onClick={() =>
                          openAuth(screen === 'login' ? 'signup' : 'login')
                        }
                        disabled={isLoggingIn}
                        className="font-bold text-primary transition-opacity hover:opacity-70"
                      >
                        {screen === 'login' ? 'Sign up' : 'Sign in'}
                      </button>
                    </p>
                  </div>
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          <p className="mt-6 text-center text-xs font-medium text-muted-foreground">
            © {new Date().getFullYear()} WizChat. Connect. Share. Discover.
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;
