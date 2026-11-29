import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import Logo from '@/components/Logo';
import { motion, AnimatePresence } from 'framer-motion';
import { Eye, EyeOff, Mail, Lock, User, CheckCircle2, XCircle } from 'lucide-react';
import OfflineScreen from '@/components/OfflineScreen';

type Screen = 'login' | 'signup';

// Password strength calculator
const getPasswordStrength = (pwd: string): { score: number; label: string; color: string } => {
  if (!pwd) return { score: 0, label: '', color: '' };
  let score = 0;
  if (pwd.length >= 8) score++;
  if (pwd.length >= 12) score++;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
  if (/\d/.test(pwd)) score++;
  if (/[^A-Za-z0-9]/.test(pwd)) score++;
  
  if (score <= 2) return { score, label: 'Weak', color: 'bg-destructive' };
  if (score <= 3) return { score, label: 'Fair', color: 'bg-orange-500' };
  if (score <= 4) return { score, label: 'Good', color: 'bg-yellow-500' };
  return { score, label: 'Strong', color: 'bg-green-500' };
};

const Login = () => {
  const { user, login, signUp, loginWithGoogle, loading } = useAuth();
  const { toast } = useToast();
  const [screen, setScreen] = useState<Screen>('login');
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
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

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

  // Animation variants
  const containerVariants = {
    hidden: { opacity: 0 },
    visible: { opacity: 1, transition: { staggerChildren: 0.08 } },
  };
  
  const itemVariants = {
    hidden: { opacity: 0, y: 16 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' as const } },
  };

  return (
    <div className="min-h-screen flex flex-col bg-background overflow-hidden relative">
      {/* Modern animated header with mesh gradient */}
      <div className="relative flex-shrink-0" style={{ minHeight: '32vh' }}>
        <div className="absolute inset-0 overflow-hidden bg-primary">
          {/* Animated mesh gradient background */}
          <div className="absolute inset-0 opacity-30">
            <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-br from-primary-foreground/20 via-transparent to-transparent" />
            <motion.div 
              animate={{ 
                scale: [1, 1.2, 1],
                opacity: [0.3, 0.5, 0.3],
              }}
              transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -top-1/4 -left-1/4 w-3/4 h-3/4 rounded-full bg-primary-foreground/10 blur-3xl"
            />
            <motion.div 
              animate={{ 
                scale: [1.2, 1, 1.2],
                opacity: [0.2, 0.4, 0.2],
              }}
              transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
              className="absolute -bottom-1/4 -right-1/4 w-3/4 h-3/4 rounded-full bg-primary-foreground/10 blur-3xl"
            />
          </div>

          {/* Floating glass orbs */}
          <motion.div
            animate={{ y: [0, -20, 0], rotate: [0, 10, 0] }}
            transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute top-[20%] left-[15%] w-20 h-20 rounded-full border border-primary-foreground/20 bg-primary-foreground/5 backdrop-blur-sm"
          />
          <motion.div
            animate={{ y: [0, 15, 0], x: [0, 10, 0] }}
            transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut', delay: 0.5 }}
            className="absolute top-[30%] right-[20%] w-16 h-16 rounded-2xl border border-primary-foreground/15 bg-primary-foreground/5 backdrop-blur-sm rotate-12"
          />
          <motion.div
            animate={{ scale: [1, 1.2, 1], opacity: [0.3, 0.6, 0.3] }}
            transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
            className="absolute bottom-[20%] left-[30%] w-12 h-12 rounded-full bg-primary-foreground/20 blur-md"
          />
        </div>

        {/* Wave separator with gradient fade */}
        <div className="absolute bottom-0 left-0 w-full overflow-hidden leading-none">
          <svg
            className="relative block w-full h-[60px]"
            viewBox="0 0 1440 120"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="waveGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="var(--background)" stopOpacity="0.8" />
                <stop offset="50%" stopColor="var(--background)" />
                <stop offset="100%" stopColor="var(--background)" stopOpacity="0.9" />
              </linearGradient>
            </defs>
            <path
              d="M0,60 C240,120 480,0 720,40 C960,80 1200,20 1440,60 L1440,120 L0,120 Z"
              className="fill-background"
            />
          </svg>
        </div>

        {/* Logo with enhanced animation */}
        <div className="relative z-10 flex flex-col items-center justify-center pt-8 pb-12" style={{ minHeight: '32vh' }}>
          <motion.div
            initial={{ opacity: 0, scale: 0.5, rotate: -10 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 0.6, type: 'spring', damping: 15 }}
            className="relative"
          >
            <div className="absolute inset-0 bg-primary-foreground/20 rounded-full blur-xl scale-110 animate-pulse" />
            <Logo size="lg" className="relative shadow-2xl ring-4 ring-primary-foreground/20" />
          </motion.div>
          
          <motion.h1 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.5 }}
            className="mt-4 text-2xl font-bold text-primary-foreground tracking-tight"
          >
            WizChat
          </motion.h1>
          <motion.p 
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.9 }}
            transition={{ delay: 0.5 }}
            className="text-sm text-primary-foreground/80 font-medium"
          >
            Connect. Share. Discover.
          </motion.p>
        </div>
      </div>

      {/* Bottom content area */}
      <div className="flex-1 bg-background px-6 pb-8 relative z-10">
        <AnimatePresence mode="wait">
          {/* Sign In Screen */}
          {screen === 'login' && (
            <motion.div
              key="login"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              exit={{ opacity: 0, x: -20, transition: { duration: 0.2 } }}
              className="max-w-sm mx-auto space-y-5 pt-2"
            >
              <motion.div variants={itemVariants}>
                <h2 className="text-2xl font-bold text-foreground tracking-tight">Welcome back</h2>
                <p className="text-muted-foreground text-sm mt-1">Sign in to continue to your account</p>
              </motion.div>

              <motion.form onSubmit={handleEmailLogin} className="space-y-4" variants={containerVariants}>
                <motion.div className="space-y-2" variants={itemVariants}>
                  <Label htmlFor="email" className="text-foreground font-medium text-sm ml-1">Email</Label>
                  <div className="relative group">
                    <div className="absolute inset-0 bg-muted/50 rounded-xl border border-border group-focus-within:border-primary group-focus-within:ring-2 group-focus-within:ring-primary/20 transition-all" />
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10" />
                    <Input
                      id="email"
                      type="email"
                      placeholder="name@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={isLoggingIn}
                      className="relative bg-transparent border-0 h-12 pl-10 text-foreground placeholder:text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0"
                    />
                  </div>
                </motion.div>

                <motion.div className="space-y-2" variants={itemVariants}>
                  <div className="flex items-center justify-between ml-1">
                    <Label htmlFor="password" className="text-foreground font-medium text-sm">Password</Label>
                    <button type="button" className="text-xs text-primary hover:underline font-medium">
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative group">
                    <div className="absolute inset-0 bg-muted/50 rounded-xl border border-border group-focus-within:border-primary group-focus-within:ring-2 group-focus-within:ring-primary/20 transition-all" />
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10" />
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={isLoggingIn}
                      className="relative bg-transparent border-0 h-12 pl-10 pr-10 text-foreground placeholder:text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0"
                    />
                    <button 
                      type="button" 
                      onClick={() => setShowPassword(!showPassword)} 
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors z-10 p-1 hover:bg-muted rounded-full"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </motion.div>

                <motion.div variants={itemVariants} className="pt-2">
                  <Button
                    type="submit"
                    disabled={isLoggingIn || !email || !password}
                    className="w-full h-12 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-xl shadow-lg shadow-primary/25 transition-all duration-200 hover:scale-[1.02] hover:shadow-xl hover:shadow-primary/30 active:scale-[0.98] disabled:opacity-50 disabled:hover:scale-100"
                  >
                    {isLoggingIn ? (
                      <div className="flex items-center gap-2">
                        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary-foreground" />
                        <span>Signing in...</span>
                      </div>
                    ) : (
                      <span className="flex items-center gap-2">
                        Sign In
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                        </svg>
                      </span>
                    )}
                  </Button>
                </motion.div>
              </motion.form>

              <motion.div variants={itemVariants} className="relative py-2">
                <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div>
                <div className="relative flex justify-center text-xs uppercase"><span className="bg-background px-3 text-muted-foreground font-medium tracking-wider">or continue with</span></div>
              </motion.div>

              <motion.div variants={itemVariants}>
                <Button 
                  onClick={handleGoogleLogin} 
                  disabled={isLoggingIn} 
                  variant="outline" 
                  className="w-full h-12 border-border hover:bg-accent text-foreground rounded-xl transition-all hover:shadow-md"
                >
                  <svg className="w-5 h-5 mr-3" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  Google
                </Button>
              </motion.div>

              <motion.p variants={itemVariants} className="text-center text-sm text-muted-foreground pt-2">
                Don't have an account?{' '}
                <button 
                  onClick={() => setScreen('signup')} 
                  className="text-primary font-semibold hover:underline underline-offset-4 decoration-2"
                >
                  Create account
                </button>
              </motion.p>
            </motion.div>
          )}

          {/* Sign Up Screen */}
          {screen === 'signup' && (
            <motion.div
              key="signup"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              exit={{ opacity: 0, x: -20, transition: { duration: 0.2 } }}
              className="max-w-sm mx-auto space-y-4 pt-2"
            >
              <motion.div variants={itemVariants}>
                <h2 className="text-2xl font-bold text-foreground tracking-tight">Create account</h2>
                <p className="text-muted-foreground text-sm mt-1">Join WizChat to connect with friends</p>
              </motion.div>

              <motion.form onSubmit={handleEmailSignUp} className="space-y-4" variants={containerVariants}>
                <motion.div className="space-y-2" variants={itemVariants}>
                  <Label htmlFor="signup-name" className="text-foreground font-medium text-sm ml-1">Name</Label>
                  <div className="relative group">
                    <div className="absolute inset-0 bg-muted/50 rounded-xl border border-border group-focus-within:border-primary group-focus-within:ring-2 group-focus-within:ring-primary/20 transition-all" />
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10" />
                    <Input 
                      id="signup-name" 
                      type="text" 
                      placeholder="Your name (optional)" 
                      value={name} 
                      onChange={(e) => setName(e.target.value)} 
                      disabled={isLoggingIn}
                      className="relative bg-transparent border-0 h-12 pl-10 text-foreground placeholder:text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0"
                    />
                  </div>
                </motion.div>

                <motion.div className="space-y-2" variants={itemVariants}>
                  <Label htmlFor="signup-email" className="text-foreground font-medium text-sm ml-1">Email</Label>
                  <div className="relative group">
                    <div className="absolute inset-0 bg-muted/50 rounded-xl border border-border group-focus-within:border-primary group-focus-within:ring-2 group-focus-within:ring-primary/20 transition-all" />
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10" />
                    <Input 
                      id="signup-email" 
                      type="email" 
                      placeholder="name@example.com" 
                      value={email} 
                      onChange={(e) => setEmail(e.target.value)} 
                      disabled={isLoggingIn}
                      className="relative bg-transparent border-0 h-12 pl-10 text-foreground placeholder:text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0"
                    />
                  </div>
                </motion.div>

                <motion.div className="space-y-2" variants={itemVariants}>
                  <Label htmlFor="signup-password" className="text-foreground font-medium text-sm ml-1">Password</Label>
                  <div className="relative group">
                    <div className="absolute inset-0 bg-muted/50 rounded-xl border border-border group-focus-within:border-primary group-focus-within:ring-2 group-focus-within:ring-primary/20 transition-all" />
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10" />
                    <Input 
                      id="signup-password" 
                      type={showPassword ? 'text' : 'password'} 
                      placeholder="Create a strong password" 
                      value={password} 
                      onChange={(e) => setPassword(e.target.value)} 
                      disabled={isLoggingIn}
                      className="relative bg-transparent border-0 h-12 pl-10 pr-10 text-foreground placeholder:text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0"
                    />
                    <button 
                      type="button" 
                      onClick={() => setShowPassword(!showPassword)} 
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground z-10 p-1 hover:bg-muted rounded-full"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  
                  {/* Password strength indicator */}
                  {password.length > 0 && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="space-y-1.5 pt-1"
                    >
                      <div className="flex gap-1.5 h-1">
                        {[1, 2, 3, 4, 5].map((i) => (
                          <div 
                            key={i} 
                            className={`flex-1 rounded-full transition-colors duration-300 ${
                              i <= passwordStrength.score ? passwordStrength.color : 'bg-muted'
                            }`}
                          />
                        ))}
                      </div>
                      <p className={`text-xs font-medium ${
                        passwordStrength.score <= 2 ? 'text-destructive' : 
                        passwordStrength.score <= 3 ? 'text-orange-600' : 
                        passwordStrength.score <= 4 ? 'text-yellow-600' : 'text-green-600'
                      }`}>
                        {passwordStrength.label}
                      </p>
                    </motion.div>
                  )}
                </motion.div>

                <motion.div className="space-y-2" variants={itemVariants}>
                  <Label htmlFor="confirm-password" className="text-foreground font-medium text-sm ml-1">Confirm Password</Label>
                  <div className="relative group">
                    <div className={`absolute inset-0 rounded-xl border transition-all ${
                      confirmPassword.length > 0 
                        ? passwordsMatch 
                          ? 'bg-green-500/5 border-green-500/30 group-focus-within:ring-2 group-focus-within:ring-green-500/20' 
                          : 'bg-destructive/5 border-destructive/30 group-focus-within:ring-2 group-focus-within:ring-destructive/20'
                        : 'bg-muted/50 border-border group-focus-within:border-primary group-focus-within:ring-2 group-focus-within:ring-primary/20'
                    }`} />
                    <Lock className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 z-10 ${
                      confirmPassword.length > 0 ? (passwordsMatch ? 'text-green-600' : 'text-destructive') : 'text-muted-foreground'
                    }`} />
                    <Input 
                      id="confirm-password" 
                      type={showConfirm ? 'text' : 'password'} 
                      placeholder="Confirm your password" 
                      value={confirmPassword} 
                      onChange={(e) => setConfirmPassword(e.target.value)} 
                      disabled={isLoggingIn}
                      className="relative bg-transparent border-0 h-12 pl-10 pr-10 text-foreground placeholder:text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0"
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 z-10 flex items-center gap-1">
                      {confirmPassword.length > 0 && (
                        <motion.span
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          className={passwordsMatch ? 'text-green-600' : 'text-destructive'}
                        >
                          {passwordsMatch ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                        </motion.span>
                      )}
                      <button 
                        type="button" 
                        onClick={() => setShowConfirm(!showConfirm)} 
                        className="text-muted-foreground hover:text-foreground p-1 hover:bg-muted rounded-full"
                      >
                        {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </motion.div>

                <motion.div variants={itemVariants} className="pt-2">
                  <Button 
                    type="submit" 
                    disabled={isLoggingIn || !email || !password || !confirmPassword || !passwordsMatch}
                    className="w-full h-12 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-xl shadow-lg shadow-primary/25 transition-all duration-200 hover:scale-[1.02] hover:shadow-xl hover:shadow-primary/30 active:scale-[0.98] disabled:opacity-50 disabled:hover:scale-100"
                  >
                    {isLoggingIn ? (
                      <div className="flex items-center gap-2">
                        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary-foreground" />
                        <span>Creating account...</span>
                      </div>
                    ) : 'Create Account'}
                  </Button>
                </motion.div>
              </motion.form>

              <motion.div variants={itemVariants} className="relative py-2">
                <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div>
                <div className="relative flex justify-center text-xs uppercase"><span className="bg-background px-3 text-muted-foreground font-medium tracking-wider">or sign up with</span></div>
              </motion.div>

              <motion.div variants={itemVariants}>
                <Button 
                  onClick={handleGoogleLogin} 
                  disabled={isLoggingIn} 
                  variant="outline" 
                  className="w-full h-12 border-border hover:bg-accent text-foreground rounded-xl transition-all hover:shadow-md"
                >
                  <svg className="w-5 h-5 mr-3" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  Google
                </Button>
              </motion.div>

              <motion.p variants={itemVariants} className="text-center text-sm text-muted-foreground pt-2">
                Already have an account?{' '}
                <button 
                  onClick={() => setScreen('login')} 
                  className="text-primary font-semibold hover:underline underline-offset-4 decoration-2"
                >
                  Sign in
                </button>
              </motion.p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default Login;
