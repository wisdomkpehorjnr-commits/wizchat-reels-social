
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import Logo from '@/components/Logo';
import OfflineScreen from '@/components/OfflineScreen';
import {
  ArrowRight,
  ChevronLeft,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

type Screen = 'welcome' | 'login' | 'signup';

const roundedFont = {
  fontFamily:
    '"Nunito", "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif',
};

const getPasswordStrength = (password: string) => {
  if (!password) return { score: 0, label: '' };

  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;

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
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (user && !loading) return <Navigate to="/" replace />;
  if (isOffline) return <OfflineScreen />;

  const passwordStrength = getPasswordStrength(password);
  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  const handleEmailLogin = async (event: FormEvent) => {
    event.preventDefault();

    if (!email || !password) {
      toast({
        title: 'Missing information',
        description: 'Please fill in all fields.',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);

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
      setIsSubmitting(false);
    }
  };

  const handleEmailSignUp = async (event: FormEvent) => {
    event.preventDefault();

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

    setIsSubmitting(true);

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
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setIsSubmitting(true);

    try {
      await loginWithGoogle();
    } catch (error: any) {
      toast({
        title: 'Google login failed',
        description: error.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const openAuth = (nextScreen: 'login' | 'signup') => {
    setScreen(nextScreen);
    setShowPassword(false);
    setShowConfirm(false);
  };

  const inputShell =
    'relative flex items-center rounded-full border border-border/70 bg-background/60 backdrop-blur-md transition-colors duration-200 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/10';

  const inputClass =
    'h-12 rounded-full border-0 bg-transparent pl-11 pr-11 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0';

  const primaryButton =
    'h-13 w-full rounded-full bg-primary font-semibold text-primary-foreground shadow-md shadow-primary/15 transition-colors duration-200 hover:bg-primary/90 active:scale-[0.99] disabled:opacity-50';

  return (
    <main
      className="relative min-h-[100svh] w-full overflow-x-hidden bg-background text-foreground"
      style={roundedFont}
    >
      {/* Minimal glass atmosphere */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -right-32 -top-32 h-80 w-80 rounded-full border border-primary/10 bg-primary/[0.07] blur-2xl" />
        <div className="absolute -bottom-40 -left-32 h-96 w-96 rounded-full border border-primary/10 bg-primary/[0.06] blur-2xl" />
      </div>

      <div className="relative z-10 flex min-h-[100svh] w-full flex-col">
        {/* WELCOME PAGE */}
        {screen === 'welcome' && (
          <section className="flex min-h-[100svh] flex-1 flex-col items-center justify-between px-6 py-10 sm:px-10 sm:py-12">
            <div className="flex items-center gap-3">
              <Logo size="lg" />
              <div>
                <p className="text-xl font-extrabold tracking-tight text-primary">
                  WizChat
                </p>
                <p className="text-[10px] font-semibold tracking-[0.18em] text-muted-foreground">
                  CONNECT. SHARE. DISCOVER.
                </p>
              </div>
            </div>

            <div className="flex w-full max-w-2xl flex-1 flex-col items-center justify-center py-12 text-center">
              {/* Simple glass logo treatment */}
              <div className="mb-10 flex h-32 w-32 items-center justify-center rounded-[2.5rem] border border-primary/20 bg-background/35 shadow-xl shadow-primary/10 backdrop-blur-xl sm:h-36 sm:w-36">
                <Logo size="xl" />
              </div>

              <p className="mb-4 text-xs font-bold uppercase tracking-[0.24em] text-primary">
                Your world, connected
              </p>

              <h1
                className="max-w-xl text-5xl font-extrabold leading-[1.08] tracking-tight text-foreground sm:text-6xl md:text-7xl"
                style={roundedFont}
              >
                Welcome to
                <span className="mt-2 block text-primary">WizChat.</span>
              </h1>

              <p className="mt-6 max-w-md text-base leading-7 text-muted-foreground sm:text-lg">
                Share moments, connect with friends and discover conversations
                that bring people closer.
              </p>
            </div>

            <div className="w-full max-w-md space-y-4">
              <Button
                type="button"
                onClick={() => openAuth('login')}
                className={primaryButton}
              >
                Next
                <ArrowRight className="ml-2 h-5 w-5" />
              </Button>

              <button
                type="button"
                onClick={() => openAuth('signup')}
                className="w-full rounded-full py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5"
              >
                New to WizChat? Create an account
              </button>
            </div>
          </section>
        )}

        {/* LOGIN / SIGNUP PAGE */}
        {(screen === 'login' || screen === 'signup') && (
          <section className="flex min-h-[100svh] flex-1 flex-col px-6 py-7 sm:px-10 sm:py-10">
            <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setScreen('welcome')}
                  disabled={isSubmitting}
                  aria-label="Back to welcome"
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-border/70 bg-background/50 text-primary backdrop-blur-md transition-colors hover:bg-primary/10 disabled:opacity-50"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>

                <div className="flex items-center gap-2">
                  <Logo size="sm" />
                  <span className="font-extrabold tracking-tight text-primary">
                    WizChat
                  </span>
                </div>
              </div>

              <div className="mx-auto my-auto w-full max-w-md py-10">
                <div className="mb-8">
                  <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-primary">
                    {screen === 'login' ? 'Good to see you again' : 'Join the community'}
                  </p>

                  <h1
                    className="text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl"
                    style={roundedFont}
                  >
                    {screen === 'login' ? 'Welcome back.' : 'Create account.'}
                  </h1>

                  <p className="mt-3 text-sm leading-6 text-muted-foreground sm:text-base">
                    {screen === 'login'
                      ? 'Sign in to continue your conversations.'
                      : 'A few details and you are ready to connect.'}
                  </p>
                </div>

                {screen === 'login' ? (
                  <form onSubmit={handleEmailLogin} className="space-y-5">
                    <div className="space-y-2">
                      <Label htmlFor="email" className="ml-1 text-sm font-semibold">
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
                          onChange={(event) => setEmail(event.target.value)}
                          disabled={isSubmitting}
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="password" className="ml-1 text-sm font-semibold">
                        Password
                      </Label>

                      <div className={inputShell}>
                        <Lock className="absolute left-4 h-5 w-5 text-primary/70" />
                        <Input
                          id="password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          placeholder="Enter your password"
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          disabled={isSubmitting}
                          className={inputClass}
                        />

                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-4 text-muted-foreground hover:text-primary"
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
                      disabled={isSubmitting || !email || !password}
                      className={primaryButton}
                    >
                      {isSubmitting ? 'Signing in...' : 'Sign in'}
                      {!isSubmitting && <ArrowRight className="ml-2 h-5 w-5" />}
                    </Button>
                  </form>
                ) : (
                  <form onSubmit={handleEmailSignUp} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="signup-name" className="ml-1 text-sm font-semibold">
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
                          onChange={(event) => setName(event.target.value)}
                          disabled={isSubmitting}
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="signup-email" className="ml-1 text-sm font-semibold">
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
                          onChange={(event) => setEmail(event.target.value)}
                          disabled={isSubmitting}
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="signup-password" className="ml-1 text-sm font-semibold">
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
                          onChange={(event) => setPassword(event.target.value)}
                          disabled={isSubmitting}
                          className={inputClass}
                        />

                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-4 text-muted-foreground hover:text-primary"
                        >
                          {showPassword ? (
                            <EyeOff className="h-5 w-5" />
                          ) : (
                            <Eye className="h-5 w-5" />
                          )}
                        </button>
                      </div>

                      {password.length > 0 && (
                        <div className="space-y-2 px-1 pt-1">
                          <div className="flex h-1.5 gap-1.5">
                            {[1, 2, 3, 4, 5].map((item) => (
                              <div
                                key={item}
                                className={`flex-1 rounded-full ${
                                  item <= passwordStrength.score
                                    ? 'bg-primary'
                                    : 'bg-muted'
                                }`}
                              />
                            ))}
                          </div>
                          <p className="text-xs font-semibold text-primary">
                            {passwordStrength.label}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="confirm-password" className="ml-1 text-sm font-semibold">
                        Confirm password
                      </Label>

                      <div className={inputShell}>
                        <Lock className="absolute left-4 h-5 w-5 text-primary/70" />
                        <Input
                          id="confirm-password"
                          type={showConfirm ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="Enter your password again"
                          value={confirmPassword}
                          onChange={(event) => setConfirmPassword(event.target.value)}
                          disabled={isSubmitting}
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
                            className="text-muted-foreground hover:text-primary"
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
                        isSubmitting ||
                        !email ||
                        !password ||
                        !confirmPassword ||
                        !passwordsMatch
                      }
                      className={primaryButton}
                    >
                      {isSubmitting ? 'Creating account...' : 'Create account'}
                      {!isSubmitting && <ArrowRight className="ml-2 h-5 w-5" />}
                    </Button>
                  </form>
                )}

                <div className="my-7 flex items-center gap-4">
                  <div className="h-px flex-1 bg-border" />
                  <span className="text-[11px] font-bold tracking-[0.16em] text-muted-foreground">
                    OR CONTINUE WITH
                  </span>
                  <div className="h-px flex-1 bg-border" />
                </div>

                <Button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={isSubmitting}
                  variant="outline"
                  className="h-12 w-full rounded-full border-border/70 bg-background/50 font-semibold backdrop-blur-md transition-colors hover:border-primary/40 hover:bg-primary/5"
                >
                  <GoogleIcon />
                  <span className="ml-3">Continue with Google</span>
                </Button>

                <div className="mt-7 text-center">
                  <p className="text-sm text-muted-foreground">
                    {screen === 'login'
                      ? "Don't have an account?"
                      : 'Already have an account?'}{' '}
                    <button
                      type="button"
                      onClick={() =>
                        openAuth(screen === 'login' ? 'signup' : 'login')
                      }
                      disabled={isSubmitting}
                      className="font-bold text-primary hover:underline"
                    >
                      {screen === 'login' ? 'Sign up' : 'Sign in'}
                    </button>
                  </p>
                </div>
              </div>

              <p className="pb-3 text-center text-xs text-muted-foreground">
                © {new Date().getFullYear()} WizChat
              </p>
            </div>
          </section>
        )}
      </div>
    </main>
  );
};

export default Login;
