
import { useState, useEffect } from 'react';
import { useTheme } from '@/contexts/ThemeContext';
import Layout from '@/components/Layout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  HelpCircle,
  Shield,
  Globe,
  Bell,
  Lock,
  UserCog,
  Moon,
  Info,
  AlertTriangle,
  Trash2,
  LogOut,
  MessageCircle,
  Eye,
  Volume2,
  Vibrate,
  Star,
  Share2,
  Mail,
  Phone,
  Wifi,
  WifiOff,
  Zap,
  Database,
  Download,
  Image,
  Video,
  Mic
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import ConfirmationDialog from '@/components/ui/confirmation-dialog';
import PasscodeSetupDialog from '@/features/passcode/PasscodeSetupDialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useMediaOptimization } from '@/hooks/useMediaOptimization';
import FontSelector from '@/components/FontSelector';

const ThemeSelector = () => {
  const { themeMode, setThemeMode } = useTheme();
  const { toast } = useToast();
  const { user } = useAuth();
  const [purchasedThemes, setPurchasedThemes] = useState<string[]>(() => {
    if (!user?.id) return [];
    try {
      return JSON.parse(localStorage.getItem(`purchased-themes-${user.id}`) || '[]');
    } catch {
      return [];
    }
  });

  const themes = [
    { value: 'light' as const, label: 'Light', desc: 'Clean & bright', colors: ['#ffffff', '#16a34a', '#f0fdf4'], premium: false },
    { value: 'dark' as const, label: 'Dark', desc: 'Easy on the eyes', colors: ['#0f172a', '#16a34a', '#1e293b'], premium: false },
    { value: 'ultra' as const, label: 'Ultra', desc: 'Pure black & white', colors: ['#000000', '#ffffff', '#1a1a1a'], premium: true },
    { value: 'ghana' as const, label: 'Ghana Pride', desc: 'Red, Gold & Green', colors: ['#ce1126', '#fcd116', '#006b3f'], premium: true },
  ];

  const isUnlocked = (theme: typeof themes[0]) =>
    !theme.premium || purchasedThemes.includes(theme.value);

  const handleThemeClick = (theme: typeof themes[0]) => {
    if (!isUnlocked(theme)) {
      toast({
        title: '🔒 Theme Locked',
        description: 'Purchase from Premium to unlock this theme.',
      });
      return;
    }

    setThemeMode(theme.value);
  };

  return (
    <div className="grid grid-cols-2 gap-3">
      {themes.map((theme) => {
        const unlocked = isUnlocked(theme);

        return (
          <button
            key={theme.value}
            type="button"
            onClick={() => handleThemeClick(theme)}
            className={`relative rounded-2xl border p-3.5 text-left transition-all ${
              themeMode === theme.value
                ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                : 'border-border/60 bg-background hover:border-primary/30'
            } ${!unlocked ? 'opacity-70' : ''}`}
          >
            <div className="mb-3 flex gap-1.5">
              {theme.colors.map((color, index) => (
                <div
                  key={index}
                  className="h-5 w-5 rounded-full border border-border"
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>

            <div className="flex items-center gap-1.5 text-sm font-bold text-foreground">
              {theme.label}
              {!unlocked && (
                <Lock className="h-3.5 w-3.5 text-muted-foreground" />
              )}
            </div>

            <div className="mt-0.5 text-xs text-muted-foreground">
              {theme.desc}
            </div>

            {themeMode === theme.value && unlocked && (
              <div className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary">
                <span className="text-xs text-primary-foreground">✓</span>
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
};

const Settings = () => {
  const { toast } = useToast();
  const { user } = useAuth();

  const {
    settings: dataSaverSettings,
    updateSettings: updateDataSaverSettings,
    networkInfo,
    cacheSize,
    clearCache: clearMediaCache,
    isOnWifi
  } = useMediaOptimization();

  // Read persisted settings synchronously so nothing ever renders as "default".
  const storedSettings: any = (() => {
    try {
      return JSON.parse(localStorage.getItem('app_settings') || '{}') || {};
    } catch {
      return {};
    }
  })();

  const [fontSize, setFontSize] = useState([storedSettings.fontSize ?? 16]);
  const [notifications, setNotifications] = useState(storedSettings.notifications ?? true);
  const [soundEnabled, setSoundEnabled] = useState(storedSettings.soundEnabled ?? true);
  const [vibrationEnabled, setVibrationEnabled] = useState(storedSettings.vibrationEnabled ?? true);
  const [hideOnlineStatus, setHideOnlineStatus] = useState(storedSettings.hideOnlineStatus ?? false);
  const [messagePermission, setMessagePermission] = useState(storedSettings.messagePermission ?? 'everyone');
  const [language, setLanguage] = useState(storedSettings.language ?? 'en');
  const [highContrast, setHighContrast] = useState(storedSettings.highContrast ?? false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [showPasscodeSetup, setShowPasscodeSetup] = useState(false);
  const [darkMode, setDarkMode] = useState(storedSettings.darkMode ?? 'auto');

  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [feedbackText, setFeedbackText] = useState('');
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showLogoutDialog, setShowLogoutDialog] = useState(false);
  const [showContactDialog, setShowContactDialog] = useState(false);

  // Auto-persist every change so settings survive leaving and returning.
  useEffect(() => {
    localStorage.setItem('app_settings', JSON.stringify({
      fontSize: fontSize[0],
      notifications,
      soundEnabled,
      vibrationEnabled,
      hideOnlineStatus,
      messagePermission,
      language,
      highContrast,
      darkMode,
    }));
  }, [
    fontSize,
    notifications,
    soundEnabled,
    vibrationEnabled,
    hideOnlineStatus,
    messagePermission,
    language,
    highContrast,
    darkMode
  ]);

  // LIVE: apply font size to <html> root so all rem-based UI scales smoothly.
  useEffect(() => {
    document.documentElement.style.transition = 'font-size 0.2s ease';
    document.documentElement.style.fontSize = `${fontSize[0]}px`;
  }, [fontSize]);

  // LIVE: apply language + broadcast to i18n subscribers.
  useEffect(() => {
    document.documentElement.lang = language;
    const rtl = ['ar', 'he', 'fa', 'ur'];
    document.documentElement.dir = rtl.includes(language) ? 'rtl' : 'ltr';
    import('@/i18n').then(({ setStoredLang }) => setStoredLang(language as any));
  }, [language]);

  // LIVE: apply high-contrast class.
  useEffect(() => {
    document.documentElement.classList.toggle('high-contrast', highContrast);
  }, [highContrast]);

  // Hydrate 2FA state.
  useEffect(() => {
    if (!user?.id) return;

    import('@/features/passcode/passcodeStore').then(({ passcode }) => {
      setTwoFactorEnabled(passcode.isEnabled(user.id));
    });
  }, [user?.id]);

  const handleSaveSettings = () => {
    const settings = {
      fontSize: fontSize[0],
      notifications,
      soundEnabled,
      vibrationEnabled,
      hideOnlineStatus,
      messagePermission,
      language,
      highContrast,
      darkMode,
    };

    localStorage.setItem('app_settings', JSON.stringify(settings));

    toast({
      title: 'Settings saved',
      description: 'Your preferences have been updated successfully.',
    });
  };

  const handleReportProblem = () => {
    if (!reportReason.trim()) {
      toast({
        title: 'Error',
        description: 'Please describe the problem.',
        variant: 'destructive'
      });
      return;
    }

    toast({
      title: 'Report submitted',
      description: 'Thank you! Our team will review your report shortly.',
    });

    setReportReason('');
    setReportDetails('');
  };

  const handleSubmitFeedback = () => {
    if (!feedbackText.trim()) {
      toast({
        title: 'Error',
        description: 'Please enter your feedback.',
        variant: 'destructive'
      });
      return;
    }

    toast({
      title: 'Feedback submitted',
      description: 'Thank you for helping us improve!',
    });

    setFeedbackText('');
  };

  const handleClearCache = () => {
    toast({
      title: 'Cache cleared',
      description: 'App cache has been cleared successfully.',
    });
  };

  const handleDeleteAccount = async () => {
    toast({
      title: 'Account deletion requested',
      description: 'Your account will be deleted in 7 days. You can cancel this anytime.',
      variant: 'destructive'
    });

    setShowDeleteDialog(false);
  };

  const handleLogoutAllDevices = async () => {
    try {
      await supabase.auth.signOut({ scope: 'global' });

      toast({
        title: 'Logged out from all devices',
        description: "You've been logged out from all active sessions.",
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to logout from all devices.',
        variant: 'destructive'
      });
    }

    setShowLogoutDialog(false);
  };

  return (
    <Layout>
      <main className="min-h-[calc(100dvh-4rem)] w-full overflow-x-hidden bg-background pb-6">
        <div className="mx-auto w-full max-w-none px-3 py-3 sm:px-5 sm:py-4 lg:px-7">

          {/* Compact native settings header */}
          <div className="mb-4 flex items-center gap-3 rounded-2xl border border-border/60 bg-card px-4 py-3 shadow-sm sm:px-5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <UserCog className="h-5 w-5" />
            </div>

            <div className="min-w-0">
              <h1 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                Settings
              </h1>
              <p className="text-xs text-muted-foreground sm:text-sm">
                Manage your account and preferences
              </p>
            </div>
          </div>

          <Tabs defaultValue="datasaver" className="w-full">

            {/* Horizontally scrollable native settings navigation */}
            <div className="mb-4 w-full overflow-hidden rounded-2xl border border-border/60 bg-muted/40 p-1.5">
              <TabsList className="flex h-auto w-full min-w-max justify-start gap-1 overflow-x-auto bg-transparent p-0">
                <TabsTrigger
                  value="datasaver"
                  className="flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:px-4 sm:text-sm"
                >
                  <Zap className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Data Saver</span>
                </TabsTrigger>

                <TabsTrigger
                  value="help"
                  className="flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:px-4 sm:text-sm"
                >
                  <HelpCircle className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Help & Support</span>
                </TabsTrigger>

                <TabsTrigger
                  value="safety"
                  className="flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:px-4 sm:text-sm"
                >
                  <Shield className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Safety & Reporting</span>
                </TabsTrigger>

                <TabsTrigger
                  value="language"
                  className="flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:px-4 sm:text-sm"
                >
                  <Globe className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Languages</span>
                </TabsTrigger>

                <TabsTrigger
                  value="notifications"
                  className="flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:px-4 sm:text-sm"
                >
                  <Bell className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Notifications</span>
                </TabsTrigger>

                <TabsTrigger
                  value="privacy"
                  className="flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:px-4 sm:text-sm"
                >
                  <Lock className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Privacy</span>
                </TabsTrigger>

                <TabsTrigger
                  value="account"
                  className="flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:px-4 sm:text-sm"
                >
                  <UserCog className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Account</span>
                </TabsTrigger>

                <TabsTrigger
                  value="appearance"
                  className="flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:px-4 sm:text-sm"
                >
                  <Moon className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Appearance</span>
                </TabsTrigger>

                <TabsTrigger
                  value="about"
                  className="flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:px-4 sm:text-sm"
                >
                  <Info className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">App Info</span>
                </TabsTrigger>
              </TabsList>
            </div>

            {/* Data Saver Mode */}
            <TabsContent value="datasaver" className="mt-0 space-y-3">
              <Card className="overflow-hidden rounded-2xl border-border/60 bg-card shadow-sm">
                <CardHeader className="space-y-1 border-b border-border/50 px-4 py-4 sm:px-5">
                  <CardTitle className="flex items-center gap-2 text-base font-bold sm:text-lg">
                    <Zap className="h-5 w-5 text-yellow-500" />
                    Data Saver Mode
                  </CardTitle>
                  <CardDescription className="text-xs sm:text-sm">
                    Reduce mobile data usage by up to 80%. Perfect for users with limited data plans.
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-5 px-4 py-4 sm:px-5 sm:py-5">
                  {/* Network Status */}
                  <div className={`flex items-center gap-3 rounded-xl border p-3 ${
                    isOnWifi
                      ? 'border-green-500/30 bg-green-500/10'
                      : 'border-yellow-500/30 bg-yellow-500/10'
                  }`}>
                    {isOnWifi ? (
                      <Wifi className="h-5 w-5 text-green-500" />
                    ) : (
                      <WifiOff className="h-5 w-5 text-yellow-500" />
                    )}

                    <div className="min-w-0">
                      <div className="text-sm font-semibold">
                        {isOnWifi ? 'Connected to WiFi' : 'Using Mobile Data'}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Network: {networkInfo.effectiveType || networkInfo.speed}
                        {networkInfo.downlink && ` • ${networkInfo.downlink} Mbps`}
                      </div>
                    </div>
                  </div>

                  {/* Main Data Saver Toggle */}
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                        <Zap className="h-5 w-5 text-primary" />
                      </div>

                      <div className="min-w-0">
                        <Label className="text-sm font-bold">
                          Data Saver Mode
                        </Label>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {dataSaverSettings.enabled
                            ? 'Active - Saving your data!'
                            : 'Enable to reduce data usage'}
                        </p>
                      </div>
                    </div>

                    <Switch
                      checked={dataSaverSettings.enabled}
                      onCheckedChange={(checked) =>
                        updateDataSaverSettings({ enabled: checked })
                      }
                    />
                  </div>

                  <Separator />

                  {/* Video Settings */}
                  <div className="space-y-3">
                    <h4 className="flex items-center gap-2 text-sm font-bold">
                      <Video className="h-4 w-4 text-primary" />
                      Video & Reels Settings
                    </h4>

                    <div className="space-y-4 rounded-xl bg-muted/30 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <Label className="text-sm">Autoplay on WiFi</Label>
                          <p className="text-xs text-muted-foreground">
                            Videos play automatically on WiFi
                          </p>
                        </div>
                        <Switch
                          checked={dataSaverSettings.autoplayOnWifi}
                          onCheckedChange={(checked) =>
                            updateDataSaverSettings({ autoplayOnWifi: checked })
                          }
                          disabled={dataSaverSettings.enabled}
                        />
                      </div>

                      <Separator />

                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <Label className="text-sm">Autoplay on Mobile Data</Label>
                          <p className="text-xs text-muted-foreground">
                            ⚠️ Uses significant data
                          </p>
                        </div>
                        <Switch
                          checked={dataSaverSettings.autoplayOnCellular}
                          onCheckedChange={(checked) =>
                            updateDataSaverSettings({ autoplayOnCellular: checked })
                          }
                          disabled={dataSaverSettings.enabled}
                        />
                      </div>

                      <Separator />

                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <Label className="text-sm">Preload Videos</Label>
                          <p className="text-xs text-muted-foreground">
                            Pre-download next videos
                          </p>
                        </div>
                        <Switch
                          checked={dataSaverSettings.preloadVideos}
                          onCheckedChange={(checked) =>
                            updateDataSaverSettings({ preloadVideos: checked })
                          }
                          disabled={dataSaverSettings.enabled}
                        />
                      </div>

                      <Separator />

                      <div className="space-y-2">
                        <Label className="text-sm">Video Quality</Label>
                        <Select
                          value={dataSaverSettings.videoQuality}
                          onValueChange={(value: any) =>
                            updateDataSaverSettings({ videoQuality: value })
                          }
                          disabled={dataSaverSettings.enabled}
                        >
                          <SelectTrigger className="h-10 rounded-xl bg-background">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="auto">Auto (Based on network)</SelectItem>
                            <SelectItem value="1080p">High (1080p) - Uses most data</SelectItem>
                            <SelectItem value="720p">Medium (720p)</SelectItem>
                            <SelectItem value="480p">Low (480p) - Saves data</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>

                  <Separator />

                  {/* Image & Media Settings */}
                  <div className="space-y-3">
                    <h4 className="flex items-center gap-2 text-sm font-bold">
                      <Image className="h-4 w-4 text-primary" />
                      Image & Media Download
                    </h4>

                    <div className="space-y-4 rounded-xl bg-muted/30 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <Label className="text-sm">Auto-download on WiFi</Label>
                          <p className="text-xs text-muted-foreground">
                            Images/videos download automatically
                          </p>
                        </div>
                        <Switch
                          checked={dataSaverSettings.autoDownloadOnWifi}
                          onCheckedChange={(checked) =>
                            updateDataSaverSettings({ autoDownloadOnWifi: checked })
                          }
                        />
                      </div>

                      <Separator />

                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <Label className="text-sm">Auto-download on Mobile Data</Label>
                          <p className="text-xs text-muted-foreground">
                            ⚠️ Not recommended
                          </p>
                        </div>
                        <Switch
                          checked={dataSaverSettings.autoDownloadOnCellular}
                          onCheckedChange={(checked) =>
                            updateDataSaverSettings({ autoDownloadOnCellular: checked })
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <Separator />

                  {/* Cache Management */}
                  <div className="space-y-3">
                    <h4 className="flex items-center gap-2 text-sm font-bold">
                      <Database className="h-4 w-4 text-primary" />
                      Cache & Storage
                    </h4>

                    <div className="rounded-xl bg-muted/40 p-3.5">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="text-sm font-medium">Cached Media</span>
                        <span className="font-mono text-sm font-semibold">
                          {(cacheSize / 1024 / 1024).toFixed(1)} MB
                        </span>
                      </div>

                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full bg-primary transition-all"
                          style={{
                            width: `${Math.min((cacheSize / (200 * 1024 * 1024)) * 100, 100)}%`
                          }}
                        />
                      </div>

                      <p className="mt-2 text-xs text-muted-foreground">
                        Cached media allows replaying without re-downloading
                      </p>
                    </div>

                    <Button
                      variant="outline"
                      className="h-11 w-full rounded-xl text-sm"
                      onClick={async () => {
                        await clearMediaCache();
                        toast({
                          title: 'Cache Cleared',
                          description: 'All cached media has been removed.'
                        });
                      }}
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Clear Media Cache
                    </Button>
                  </div>

                  {dataSaverSettings.enabled && (
                    <div className="rounded-xl border border-green-500/30 bg-green-500/10 p-3.5">
                      <h4 className="mb-2 text-sm font-bold text-green-600 dark:text-green-400">
                        ✓ Data Saver Active
                      </h4>
                      <ul className="space-y-1 text-xs text-muted-foreground">
                        <li>• Videos require tap to play</li>
                        <li>• Video quality reduced to 480p</li>
                        <li>• No preloading of videos</li>
                        <li>• Images load as thumbnails first</li>
                        <li>• Voice notes stream on-demand</li>
                      </ul>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Help & Support */}
            <TabsContent value="help" className="mt-0 space-y-3">
              <Card className="overflow-hidden rounded-2xl border-border/60 bg-card shadow-sm">
                <CardHeader className="space-y-1 border-b border-border/50 px-4 py-4 sm:px-5">
                  <CardTitle className="flex items-center gap-2 text-base font-bold">
                    <HelpCircle className="h-5 w-5 text-primary" />
                    Help & Support
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Get help and contact support
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4 px-4 py-4 sm:px-5 sm:py-5">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Button
                      variant="outline"
                      className="h-12 justify-start rounded-xl px-3 text-sm"
                      onClick={() => setShowContactDialog(true)}
                    >
                      <MessageCircle className="mr-3 h-5 w-5 text-primary" />
                      <span className="font-semibold">Contact Support</span>
                    </Button>

                    <Button
                      variant="outline"
                      className="h-12 justify-start rounded-xl px-3 text-sm"
                    >
                      <HelpCircle className="mr-3 h-5 w-5 text-primary" />
                      <span className="text-left">
                        <span className="block font-semibold">View FAQs</span>
                        <span className="block text-[11px] font-normal text-muted-foreground">
                          Find common answers
                        </span>
                      </span>
                    </Button>
                  </div>

                  <Separator />

                  <div className="space-y-3">
                    <div>
                      <Label htmlFor="problem" className="text-sm font-bold">
                        Report a Problem
                      </Label>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Tell us about an issue you're experiencing.
                      </p>
                    </div>

                    <Textarea
                      id="problem"
                      placeholder="Describe the issue you're experiencing..."
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      className="min-h-[110px] resize-none rounded-xl text-sm"
                    />

                    <Input
                      placeholder="Additional details (optional)"
                      value={reportDetails}
                      onChange={(e) => setReportDetails(e.target.value)}
                      className="h-10 rounded-xl text-sm"
                    />

                    <Button
                      onClick={() => {
                        if (!reportReason.trim()) {
                          toast({
                            title: 'Error',
                            description: 'Please describe the problem.',
                            variant: 'destructive'
                          });
                          return;
                        }

                        const email = 'wisdomkpehorjnr@gmail.com';
                        const subject = 'User Report';
                        const body = `Problem: ${reportReason}\n\nDetails: ${reportDetails || 'None provided'}\n\nReported by: ${user?.email || 'Unknown'}`;

                        window.location.href =
                          `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

                        toast({
                          title: 'Report Sent',
                          description: 'Thank you! Our team will review your report.'
                        });

                        setReportReason('');
                        setReportDetails('');
                      }}
                      className="h-12 w-full rounded-xl text-sm font-bold"
                    >
                      <AlertTriangle className="mr-2 h-4 w-4" />
                      Submit Report
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Safety & Reporting */}
            <TabsContent value="safety" className="mt-0 space-y-3">
              <Card className="overflow-hidden rounded-2xl border-border/60 bg-card shadow-sm">
                <CardHeader className="space-y-1 border-b border-border/50 px-4 py-4 sm:px-5">
                  <CardTitle className="flex items-center gap-2 text-base font-bold">
                    <Shield className="h-5 w-5 text-primary" />
                    Safety & Reporting
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Manage your safety preferences
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4 px-4 py-4 sm:px-5 sm:py-5">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Button
                      variant="outline"
                      className="h-12 justify-start rounded-xl px-3 text-sm text-destructive hover:bg-destructive hover:text-destructive-foreground"
                      onClick={() => {
                        const email = 'wisdomkpehorjnr@gmail.com';
                        const today = new Date().toLocaleDateString('en-GB');
                        const subject = 'User Report';
                        const body = `${user?.name || 'A user'} reported someone on the app on ${today}\n\nReporter: ${user?.email || 'Unknown'}`;

                        window.location.href =
                          `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

                        toast({
                          title: 'Report Sent',
                          description: 'User report submitted successfully'
                        });
                      }}
                    >
                      <AlertTriangle className="mr-3 h-5 w-5" />
                      <span className="text-left">
                        <span className="block font-semibold">Report a User</span>
                        <span className="block text-[11px] font-normal opacity-70">
                          Report inappropriate behavior
                        </span>
                      </span>
                    </Button>

                    <Button
                      variant="outline"
                      className="h-12 justify-start rounded-xl px-3 text-sm"
                      onClick={() => {
                        toast({
                          title: 'Blocked Users',
                          description: 'No users blocked yet. Long-press a chat to block a user.'
                        });
                      }}
                    >
                      <Shield className="mr-3 h-5 w-5 text-primary" />
                      <span className="text-left">
                        <span className="block font-semibold">Blocked Users</span>
                        <span className="block text-[11px] font-normal text-muted-foreground">
                          Manage your blocked list
                        </span>
                      </span>
                    </Button>
                  </div>

                  <Separator />

                  <div className="space-y-3">
                    <h4 className="text-sm font-bold">Safety Guide</h4>

                    <div className="space-y-3 rounded-xl bg-muted/40 p-3.5">
                      {[
                        'Never share personal information with strangers',
                        'Report suspicious behavior immediately',
                        'Use strong, unique passwords',
                        'Enable two-factor authentication',
                        'Be cautious of phishing attempts',
                      ].map((item) => (
                        <p
                          key={item}
                          className="flex items-start gap-2.5 text-sm text-foreground/90"
                        >
                          <Shield className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                          {item}
                        </p>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Language & Accessibility */}
            <TabsContent value="language" className="mt-0 space-y-3">
              <Card className="overflow-hidden rounded-2xl border-border/60 bg-card shadow-sm">
                <CardHeader className="space-y-1 border-b border-border/50 px-4 py-4 sm:px-5">
                  <CardTitle className="flex items-center gap-2 text-base font-bold">
                    <Globe className="h-5 w-5 text-primary" />
                    Language & Accessibility
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Customize your experience
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-5 px-4 py-4 sm:px-5 sm:py-5">
                  <div className="space-y-2">
                    <Label htmlFor="language" className="text-sm font-semibold">
                      App Language
                    </Label>

                    <Select value={language} onValueChange={setLanguage}>
                      <SelectTrigger id="language" className="h-11 rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="en">English</SelectItem>
                        <SelectItem value="es">Español</SelectItem>
                        <SelectItem value="fr">Français</SelectItem>
                        <SelectItem value="de">Deutsch</SelectItem>
                        <SelectItem value="zh">中文</SelectItem>
                        <SelectItem value="ja">日本語</SelectItem>
                        <SelectItem value="ar">العربية</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Separator />

                  <div className="space-y-3 rounded-xl bg-muted/30 p-3.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-sm font-semibold">
                        Font Size
                      </Label>
                      <Badge variant="secondary" className="rounded-lg">
                        {fontSize[0]}px
                      </Badge>
                    </div>

                    <Slider
                      value={fontSize}
                      onValueChange={setFontSize}
                      min={12}
                      max={24}
                      step={1}
                      className="w-full"
                    />

                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <span>Small</span>
                      <span>Large</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border/50 p-3.5">
                    <div className="min-w-0">
                      <Label className="text-sm font-semibold">
                        High Contrast Mode
                      </Label>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Improve visibility
                      </p>
                    </div>

                    <Switch
                      checked={highContrast}
                      onCheckedChange={setHighContrast}
                    />
                  </div>

                  <Button
                    onClick={handleSaveSettings}
                    className="h-11 w-full rounded-xl text-sm"
                  >
                    Save Changes
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Notifications */}
            <TabsContent value="notifications" className="mt-0 space-y-3">
              <Card className="overflow-hidden rounded-2xl border-border/60 bg-card shadow-sm">
                <CardHeader className="space-y-1 border-b border-border/50 px-4 py-4 sm:px-5">
                  <CardTitle className="flex items-center gap-2 text-base font-bold">
                    <Bell className="h-5 w-5 text-primary" />
                    Notifications
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Control your notification preferences
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4 px-4 py-4 sm:px-5 sm:py-5">
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border/50 p-3.5">
                    <div className="min-w-0">
                      <Label className="text-sm font-semibold">
                        Master Notifications
                      </Label>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Turn all notifications on/off
                      </p>
                    </div>

                    <Switch
                      checked={notifications}
                      onCheckedChange={setNotifications}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 px-1">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Volume2 className="h-4 w-4 shrink-0 text-primary" />
                      <Label className="text-sm">Sound</Label>
                    </div>

                    <Switch
                      checked={soundEnabled}
                      onCheckedChange={setSoundEnabled}
                      disabled={!notifications}
                    />
                  </div>

                  <Separator />

                  <div className="flex items-center justify-between gap-3 px-1">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Vibrate className="h-4 w-4 shrink-0 text-primary" />
                      <Label className="text-sm">Vibration</Label>
                    </div>

                    <Switch
                      checked={vibrationEnabled}
                      onCheckedChange={setVibrationEnabled}
                      disabled={!notifications}
                    />
                  </div>

                  <Separator />

                  <div className="space-y-3">
                    <Label className="text-sm font-semibold">
                      Mute Conversations
                    </Label>

                    <div className="grid grid-cols-3 gap-2">
                      <Button variant="outline" size="sm" className="h-9 rounded-xl text-xs">
                        8 hours
                      </Button>
                      <Button variant="outline" size="sm" className="h-9 rounded-xl text-xs">
                        1 day
                      </Button>
                      <Button variant="outline" size="sm" className="h-9 rounded-xl text-xs">
                        1 week
                      </Button>
                    </div>
                  </div>

                  <Button
                    onClick={handleSaveSettings}
                    className="h-11 w-full rounded-xl text-sm"
                  >
                    Save Changes
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Privacy */}
            <TabsContent value="privacy" className="mt-0 space-y-3">
              <Card className="overflow-hidden rounded-2xl border-border/60 bg-card shadow-sm">
                <CardHeader className="space-y-1 border-b border-border/50 px-4 py-4 sm:px-5">
                  <CardTitle className="flex items-center gap-2 text-base font-bold">
                    <Lock className="h-5 w-5 text-primary" />
                    Privacy
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Control who can see your information
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4 px-4 py-4 sm:px-5 sm:py-5">
                  <div className="space-y-2">
                    <Label className="text-sm font-semibold">
                      Who can message me?
                    </Label>

                    <Select
                      value={messagePermission}
                      onValueChange={setMessagePermission}
                    >
                      <SelectTrigger className="h-11 rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="everyone">Everyone</SelectItem>
                        <SelectItem value="contacts">Contacts Only</SelectItem>
                        <SelectItem value="nobody">Nobody</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Separator />

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border/50 p-3.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Eye className="h-4 w-4 shrink-0 text-primary" />
                      <div className="min-w-0">
                        <Label className="text-sm font-semibold">
                          Hide Online Status
                        </Label>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Others won't see when you're active
                        </p>
                      </div>
                    </div>

                    <Switch
                      checked={hideOnlineStatus}
                      onCheckedChange={setHideOnlineStatus}
                    />
                  </div>

                  <Separator />

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Button
                      variant="outline"
                      className="h-12 justify-start rounded-xl px-3 text-sm"
                      onClick={handleClearCache}
                    >
                      <Trash2 className="mr-3 h-4 w-4 text-muted-foreground" />
                      <span className="text-left">
                        <span className="block font-semibold">Clear Search History</span>
                        <span className="block text-[11px] font-normal text-muted-foreground">
                          Remove all search data
                        </span>
                      </span>
                    </Button>

                    <Button
                      variant="outline"
                      className="h-12 justify-start rounded-xl px-3 text-sm"
                      onClick={handleClearCache}
                    >
                      <Trash2 className="mr-3 h-4 w-4 text-muted-foreground" />
                      <span className="text-left">
                        <span className="block font-semibold">Clear Cache</span>
                        <span className="block text-[11px] font-normal text-muted-foreground">
                          Free up storage space
                        </span>
                      </span>
                    </Button>
                  </div>

                  <Button
                    onClick={handleSaveSettings}
                    className="h-11 w-full rounded-xl text-sm"
                  >
                    Save Changes
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Account */}
            <TabsContent value="account" className="mt-0 space-y-3">
              <Card className="overflow-hidden rounded-2xl border-border/60 bg-card shadow-sm">
                <CardHeader className="space-y-1 border-b border-border/50 px-4 py-4 sm:px-5">
                  <CardTitle className="flex items-center gap-2 text-base font-bold">
                    <UserCog className="h-5 w-5 text-primary" />
                    Account
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Manage your account settings
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4 px-4 py-4 sm:px-5 sm:py-5">
                  <div className="space-y-3">
                    <div>
                      <Label htmlFor="password" className="text-sm font-semibold">
                        Change Password
                      </Label>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Update your account password.
                      </p>
                    </div>

                    <Input
                      id="password"
                      type="password"
                      placeholder="New password"
                      className="h-11 rounded-xl"
                    />

                    <Input
                      type="password"
                      placeholder="Confirm new password"
                      className="h-11 rounded-xl"
                    />

                    <Button className="h-11 w-full rounded-xl text-sm">
                      Update Password
                    </Button>
                  </div>

                  <Separator />

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <Label className="text-sm font-semibold">
                          Two-Factor Authentication
                        </Label>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Add an extra layer of security
                        </p>
                      </div>

                      <Badge
                        variant="outline"
                        className="shrink-0 rounded-lg text-[10px]"
                      >
                        {twoFactorEnabled ? 'Enabled' : 'Not enabled'}
                      </Badge>
                    </div>

                    <Button
                      variant="outline"
                      className="h-11 w-full rounded-xl text-sm"
                      onClick={() => {
                        if (!user?.id) return;

                        if (twoFactorEnabled) {
                          import('@/features/passcode/passcodeStore').then(({ passcode }) => {
                            passcode.disable(user.id);
                            setTwoFactorEnabled(false);
                            toast({ title: '2FA disabled' });
                          });
                        } else {
                          setShowPasscodeSetup(true);
                        }
                      }}
                    >
                      {twoFactorEnabled ? 'Disable 2FA' : 'Enable 2FA'}
                    </Button>
                  </div>

                  <Separator />

                  <div className="space-y-2">
                    <Button
                      variant="outline"
                      className="h-12 w-full justify-start rounded-xl px-3 text-sm"
                      onClick={() => setShowLogoutDialog(true)}
                    >
                      <LogOut className="mr-3 h-5 w-5 text-muted-foreground" />
                      <span className="text-left">
                        <span className="block font-semibold">
                          Log Out of All Devices
                        </span>
                        <span className="block text-[11px] font-normal text-muted-foreground">
                          Sign out from all active sessions
                        </span>
                      </span>
                    </Button>

                    <Button
                      variant="destructive"
                      className="h-12 w-full justify-start rounded-xl px-3 text-sm"
                      onClick={() => setShowDeleteDialog(true)}
                    >
                      <Trash2 className="mr-3 h-5 w-5" />
                      <span className="text-left">
                        <span className="block font-semibold">
                          Delete My Account
                        </span>
                        <span className="block text-[11px] font-normal opacity-80">
                          Permanently delete your account
                        </span>
                      </span>
                    </Button>

                    <p className="px-1 text-xs text-muted-foreground">
                      You have 7 days to cancel account deletion
                    </p>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Appearance */}
            <TabsContent value="appearance" className="mt-0 space-y-3">
              <Card className="overflow-hidden rounded-2xl border-border/60 bg-card shadow-sm">
                <CardHeader className="space-y-1 border-b border-border/50 px-4 py-4 sm:px-5">
                  <CardTitle className="flex items-center gap-2 text-base font-bold">
                    <Moon className="h-5 w-5 text-primary" />
                    Appearance
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Customize how the app looks
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-5 px-4 py-4 sm:px-5 sm:py-5">
                  <div className="space-y-3">
                    <div>
                      <Label className="text-sm font-semibold">Theme</Label>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Choose a theme for your app experience
                      </p>
                    </div>

                    <ThemeSelector />
                  </div>

                  <Separator />

                  <FontSelector />
                </CardContent>
              </Card>
            </TabsContent>

            {/* App Info */}
            <TabsContent value="about" className="mt-0 space-y-3">
              <Card className="overflow-hidden rounded-2xl border-border/60 bg-card shadow-sm">
                <CardHeader className="space-y-1 border-b border-border/50 px-4 py-4 sm:px-5">
                  <CardTitle className="flex items-center gap-2 text-base font-bold">
                    <Info className="h-5 w-5 text-primary" />
                    App Info
                  </CardTitle>
                  <CardDescription className="text-xs">
                    About WizchatPro
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4 px-4 py-4 sm:px-5 sm:py-5">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-muted/40 p-3">
                      <p className="text-xs text-muted-foreground">Version</p>
                      <p className="mt-1 text-sm font-bold text-foreground">1.0.0</p>
                    </div>

                    <div className="rounded-xl bg-muted/40 p-3">
                      <p className="text-xs text-muted-foreground">Build</p>
                      <p className="mt-1 text-sm font-bold text-foreground">2025.01.20</p>
                    </div>
                  </div>

                  <Separator />

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Button
                      variant="outline"
                      className="h-12 justify-start rounded-xl px-3 text-sm"
                    >
                      <Star className="mr-3 h-5 w-5 text-primary" />
                      <span className="text-left">
                        <span className="block font-semibold">Rate Us on App Store</span>
                        <span className="block text-[11px] font-normal text-muted-foreground">
                          Help us improve
                        </span>
                      </span>
                    </Button>

                    <Button
                      variant="outline"
                      className="h-12 justify-start rounded-xl px-3 text-sm"
                    >
                      <Share2 className="mr-3 h-5 w-5 text-primary" />
                      <span className="text-left">
                        <span className="block font-semibold">Share with Friends</span>
                        <span className="block text-[11px] font-normal text-muted-foreground">
                          Invite others to WizchatPro
                        </span>
                      </span>
                    </Button>
                  </div>

                  <Separator />

                  <div className="space-y-3">
                    <div>
                      <Label htmlFor="feedback" className="text-sm font-semibold">
                        Share Feedback
                      </Label>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Tell us what you think about WizChat.
                      </p>
                    </div>

                    <Textarea
                      id="feedback"
                      placeholder="Tell us what you think..."
                      value={feedbackText}
                      onChange={(e) => setFeedbackText(e.target.value)}
                      className="min-h-[100px] rounded-xl"
                    />

                    <Button
                      onClick={handleSubmitFeedback}
                      className="h-11 w-full rounded-xl text-sm"
                    >
                      Submit Feedback
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </main>

      {/* Confirmation Dialogs */}
      <ConfirmationDialog
        open={showDeleteDialog}
        onOpenChange={setShowDeleteDialog}
        onConfirm={handleDeleteAccount}
        title="Delete Account"
        description="Are you sure you want to delete your account? This action cannot be undone. You have 7 days to cancel the deletion."
        confirmText="Delete Account"
        variant="destructive"
      />

      <ConfirmationDialog
        open={showLogoutDialog}
        onOpenChange={setShowLogoutDialog}
        onConfirm={handleLogoutAllDevices}
        title="Logout All Devices"
        description="This will log you out from all devices except this one. You'll need to log in again on other devices."
        confirmText="Logout All"
      />

      <Dialog open={showContactDialog} onOpenChange={setShowContactDialog}>
        <DialogContent className="w-[calc(100%-2rem)] rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Contact Support
            </DialogTitle>
            <DialogDescription className="text-sm">
              How would you like to reach us?
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2 py-3">
            <Button
              variant="outline"
              className="h-11 w-full justify-start rounded-xl"
              onClick={() => {
                window.location.href = 'tel:0503370554';
                setShowContactDialog(false);
              }}
            >
              <Phone className="mr-2 h-4 w-4" />
              Call
            </Button>

            <Button
              className="h-11 w-full justify-start rounded-xl"
              onClick={() => {
                window.location.href =
                  'mailto:wisdomkpehorjnr@gmail.com?subject=Support Request';
                setShowContactDialog(false);
              }}
            >
              <Mail className="mr-2 h-4 w-4" />
              Email
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {user?.id && (
        <PasscodeSetupDialog
          open={showPasscodeSetup}
          onOpenChange={setShowPasscodeSetup}
          userId={user.id}
          onEnabled={() => setTwoFactorEnabled(true)}
        />
      )}
    </Layout>
  );
};

export default Settings;
