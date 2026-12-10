import { useEffect, useState } from 'react';
import { useTheme } from '@/contexts/ThemeContext';
import Layout from '@/components/Layout';
import {
  Card,
  CardContent,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Separator } from '@/components/ui/separator';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
  Image,
  Video,
  ChevronRight,
  Check,
  Settings2,
  Smartphone,
  HardDrive,
  Palette,
  Type,
  ShieldCheck,
  CircleHelp,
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

type ThemeValue = 'light' | 'dark' | 'ultra' | 'ghana';

const SettingRow = ({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon?: any;
  title: string;
  description?: string;
  children: React.ReactNode;
}) => (
  <div className="flex min-w-0 items-center justify-between gap-4 py-3.5">
    <div className="flex min-w-0 items-center gap-3">
      {Icon && (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-muted/70 text-primary">
          <Icon className="h-[18px] w-[18px]" />
        </div>
      )}
      <div className="min-w-0">
        <p className="text-[14px] font-semibold leading-tight text-foreground">
          {title}
        </p>
        {description && (
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
      </div>
    </div>
    <div className="shrink-0">{children}</div>
  </div>
);

const SettingGroup = ({
  title,
  description,
  icon: Icon,
  children,
}: {
  title: string;
  description?: string;
  icon?: any;
  children: React.ReactNode;
}) => (
  <Card className="overflow-hidden rounded-[24px] border-border/60 bg-card shadow-sm">
    <div className="flex items-center gap-3 border-b border-border/50 px-4 py-4 sm:px-5">
      {Icon && (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Icon className="h-5 w-5" />
        </div>
      )}
      <div className="min-w-0">
        <h2 className="text-[15px] font-bold text-foreground sm:text-base">
          {title}
        </h2>
        {description && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            {description}
          </p>
        )}
      </div>
    </div>
    <CardContent className="px-4 py-1 sm:px-5">
      {children}
    </CardContent>
  </Card>
);

const ActionRow = ({
  icon: Icon,
  title,
  description,
  onClick,
  destructive = false,
}: {
  icon: any;
  title: string;
  description?: string;
  onClick: () => void;
  destructive?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex w-full items-center gap-3 rounded-2xl px-2 py-3 text-left transition-colors hover:bg-muted/60 active:scale-[0.99]"
  >
    <div
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
        destructive
          ? 'bg-destructive/10 text-destructive'
          : 'bg-muted/70 text-primary'
      }`}
    >
      <Icon className="h-[18px] w-[18px]" />
    </div>
    <div className="min-w-0 flex-1">
      <p
        className={`text-sm font-semibold ${
          destructive ? 'text-destructive' : 'text-foreground'
        }`}
      >
        {title}
      </p>
      {description && (
        <p className="mt-0.5 text-xs text-muted-foreground">
          {description}
        </p>
      )}
    </div>
    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/70" />
  </button>
);

const ThemeSelector = () => {
  const { themeMode, setThemeMode } = useTheme();
  const { toast } = useToast();
  const { user } = useAuth();

  const [purchasedThemes, setPurchasedThemes] = useState<string[]>([]);

  useEffect(() => {
    if (!user?.id) {
      setPurchasedThemes([]);
      return;
    }

    try {
      setPurchasedThemes(
        JSON.parse(
          localStorage.getItem(`purchased-themes-${user.id}`) || '[]'
        )
      );
    } catch {
      setPurchasedThemes([]);
    }
  }, [user?.id]);

  const themes: {
    value: ThemeValue;
    label: string;
    description: string;
    colors: string[];
    premium: boolean;
  }[] = [
    {
      value: 'light',
      label: 'Light',
      description: 'Clean and bright',
      colors: ['#ffffff', '#16a34a', '#f0fdf4'],
      premium: false,
    },
    {
      value: 'dark',
      label: 'Dark',
      description: 'Comfortable at night',
      colors: ['#0f172a', '#16a34a', '#1e293b'],
      premium: false,
    },
    {
      value: 'ultra',
      label: 'Ultra',
      description: 'Pure black and white',
      colors: ['#000000', '#ffffff', '#1a1a1a'],
      premium: true,
    },
    {
      value: 'ghana',
      label: 'Ghana Pride',
      description: 'Red, gold and green',
      colors: ['#ce1126', '#fcd116', '#006b3f'],
      premium: true,
    },
  ];

  const handleSelect = (theme: typeof themes[number]) => {
    const unlocked =
      !theme.premium || purchasedThemes.includes(theme.value);

    if (!unlocked) {
      toast({
        title: 'Theme locked',
        description: 'Purchase this theme from Premium to unlock it.',
      });
      return;
    }

    setThemeMode(theme.value);
  };

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {themes.map((theme) => {
        const unlocked =
          !theme.premium || purchasedThemes.includes(theme.value);
        const selected = themeMode === theme.value;

        return (
          <button
            key={theme.value}
            type="button"
            onClick={() => handleSelect(theme)}
            className={`relative flex min-h-[104px] items-center gap-3 rounded-[20px] border p-3.5 text-left transition-all active:scale-[0.98] ${
              selected
                ? 'border-primary bg-primary/[0.07] ring-1 ring-primary/30'
                : 'border-border/60 bg-muted/20 hover:bg-muted/40'
            } ${!unlocked ? 'opacity-75' : ''}`}
          >
            <div className="flex shrink-0 flex-col gap-1.5">
              <div className="flex gap-1.5">
                {theme.colors.map((color, index) => (
                  <span
                    key={index}
                    className="h-5 w-5 rounded-full border border-black/10"
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full w-2/3 rounded-full"
                  style={{ backgroundColor: theme.colors[1] }}
                />
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-foreground">
                {theme.label}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {theme.description}
              </p>
              {!unlocked && (
                <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-muted-foreground">
                  <Lock className="h-3 w-3" />
                  Premium
                </span>
              )}
            </div>

            {selected && unlocked && (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Check className="h-3.5 w-3.5" />
              </span>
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
    isOnWifi,
  } = useMediaOptimization();

  const getStoredSettings = () => {
    try {
      return JSON.parse(localStorage.getItem('app_settings') || '{}') || {};
    } catch {
      return {};
    }
  };

  const [storedSettings] = useState(getStoredSettings);

  const [fontSize, setFontSize] = useState([
    storedSettings.fontSize ?? (window.innerWidth < 768 ? 13 : 16),
  ]);
  const [notifications, setNotifications] = useState(
    storedSettings.notifications ?? true
  );
  const [soundEnabled, setSoundEnabled] = useState(
    storedSettings.soundEnabled ?? true
  );
  const [vibrationEnabled, setVibrationEnabled] = useState(
    storedSettings.vibrationEnabled ?? true
  );
  const [hideOnlineStatus, setHideOnlineStatus] = useState(
    storedSettings.hideOnlineStatus ?? false
  );
  const [messagePermission, setMessagePermission] = useState(
    storedSettings.messagePermission ?? 'everyone'
  );
  const [language, setLanguage] = useState(
    storedSettings.language ?? 'en'
  );
  const [highContrast, setHighContrast] = useState(
    storedSettings.highContrast ?? false
  );
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);

  const [showPasscodeSetup, setShowPasscodeSetup] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showLogoutDialog, setShowLogoutDialog] = useState(false);
  const [showContactDialog, setShowContactDialog] = useState(false);

  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [feedbackText, setFeedbackText] = useState('');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);

  useEffect(() => {
    localStorage.setItem(
      'app_settings',
      JSON.stringify({
        fontSize: fontSize[0],
        notifications,
        soundEnabled,
        vibrationEnabled,
        hideOnlineStatus,
        messagePermission,
        language,
        highContrast,
      })
    );
  }, [
    fontSize,
    notifications,
    soundEnabled,
    vibrationEnabled,
    hideOnlineStatus,
    messagePermission,
    language,
    highContrast,
  ]);

  useEffect(() => {
    document.documentElement.style.transition = 'font-size 0.2s ease';
    document.documentElement.style.fontSize = `${fontSize[0]}px`;
  }, [fontSize]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = ['ar', 'he', 'fa', 'ur'].includes(language)
      ? 'rtl'
      : 'ltr';

    import('@/i18n').then(({ setStoredLang }) => {
      setStoredLang(language as any);
    });
  }, [language]);

  useEffect(() => {
    document.documentElement.classList.toggle(
      'high-contrast',
      highContrast
    );
  }, [highContrast]);

  useEffect(() => {
    if (!user?.id) return;

    import('@/features/passcode/passcodeStore').then(({ passcode }) => {
      setTwoFactorEnabled(passcode.isEnabled(user.id));
    });
  }, [user?.id]);

  const handleSaveSettings = () => {
    localStorage.setItem(
      'app_settings',
      JSON.stringify({
        fontSize: fontSize[0],
        notifications,
        soundEnabled,
        vibrationEnabled,
        hideOnlineStatus,
        messagePermission,
        language,
        highContrast,
      })
    );

    toast({
      title: 'Settings saved',
      description: 'Your preferences have been updated.',
    });
  };

  const handleClearMediaCache = async () => {
    try {
      await clearMediaCache();
      toast({
        title: 'Cache cleared',
        description: 'Cached media has been removed.',
      });
    } catch {
      toast({
        title: 'Unable to clear cache',
        description: 'Please try again.',
        variant: 'destructive',
      });
    }
  };

  const handleReportProblem = () => {
    if (!reportReason.trim()) {
      toast({
        title: 'Describe the problem',
        description: 'Please enter a description before submitting.',
        variant: 'destructive',
      });
      return;
    }

    const email = 'wisdomkpehorjnr@gmail.com';
    const subject = 'WizChat User Report';
    const body = `Problem: ${reportReason}\n\nDetails: ${
      reportDetails || 'None provided'
    }\n\nReported by: ${user?.email || 'Unknown'}`;

    window.location.href = `mailto:${email}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(body)}`;

    setReportReason('');
    setReportDetails('');
  };

  const handleSubmitFeedback = () => {
    if (!feedbackText.trim()) {
      toast({
        title: 'Enter your feedback',
        description: 'Please write something before submitting.',
        variant: 'destructive',
      });
      return;
    }

    const email = 'wisdomkpehorjnr@gmail.com';
    const subject = 'WizChat Feedback';
    const body = `${feedbackText}\n\nFrom: ${user?.email || 'Unknown'}`;

    window.location.href = `mailto:${email}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(body)}`;

    setFeedbackText('');
  };

  const handleDeleteAccount = async () => {
    toast({
      title: 'Account deletion requested',
      description:
        'Your account deletion request has been noted. Contact support to complete the process.',
      variant: 'destructive',
    });

    setShowDeleteDialog(false);
  };

  const handleLogoutAllDevices = async () => {
    try {
      await supabase.auth.signOut({ scope: 'global' });

      toast({
        title: 'Logged out from all devices',
        description: 'Your active sessions have been signed out.',
      });
    } catch {
      toast({
        title: 'Unable to log out',
        description: 'Please try again.',
        variant: 'destructive',
      });
    }

    setShowLogoutDialog(false);
  };

  const handlePasswordUpdate = async () => {
    if (newPassword.length < 6) {
      toast({
        title: 'Password too short',
        description: 'Your password must contain at least 6 characters.',
        variant: 'destructive',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      toast({
        title: 'Passwords do not match',
        description: 'Please check both password fields.',
        variant: 'destructive',
      });
      return;
    }

    setUpdatingPassword(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) throw error;

      toast({
        title: 'Password updated',
        description: 'Your password has been changed successfully.',
      });

      setNewPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      toast({
        title: 'Password update failed',
        description: error?.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleShareApp = async () => {
    const shareData = {
      title: 'WizChat',
      text: 'Join me on WizChat!',
      url: window.location.origin,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(
          `${shareData.text} ${shareData.url}`
        );
        toast({
          title: 'Link copied',
          description: 'Share the link with your friends.',
        });
      } else {
        toast({
          title: 'Sharing unavailable',
          description: 'Your device does not support sharing here.',
        });
      }
    } catch (error: any) {
      if (error?.name !== 'AbortError') {
        toast({
          title: 'Unable to share',
          description: 'Please try again.',
          variant: 'destructive',
        });
      }
    }
  };

  const openSupportEmail = () => {
    window.location.href =
      'mailto:wisdomkpehorjnr@gmail.com?subject=Support Request';
    setShowContactDialog(false);
  };

  const openSupportPhone = () => {
    window.location.href = 'tel:0503370554';
    setShowContactDialog(false);
  };

  const tabs = [
    { value: 'datasaver', label: 'Data', icon: Zap },
    { value: 'help', label: 'Help', icon: HelpCircle },
    { value: 'safety', label: 'Safety', icon: Shield },
    { value: 'language', label: 'Language', icon: Globe },
    { value: 'notifications', label: 'Alerts', icon: Bell },
    { value: 'privacy', label: 'Privacy', icon: Lock },
    { value: 'account', label: 'Account', icon: UserCog },
    { value: 'appearance', label: 'Appearance', icon: Palette },
    { value: 'about', label: 'About', icon: Info },
  ];

  return (
    <Layout>
      <main className="min-h-[100dvh] w-full overflow-x-hidden bg-background pb-8">
        <div className="mx-auto w-full max-w-[1100px] px-3 pb-8 pt-3 sm:px-5 sm:pt-5 lg:px-7">
          {/* Page heading */}
          <div className="mb-5 flex items-center gap-3 px-1">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] bg-primary text-primary-foreground shadow-sm">
              <Settings2 className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">
                Settings
              </h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Make WizChat work the way you like
              </p>
            </div>
          </div>

          {/* Settings navigation */}
          <Tabs defaultValue="datasaver" className="w-full">
            <div className="sticky top-0 z-20 -mx-3 mb-5 border-b border-border/50 bg-background/95 px-3 py-2 backdrop-blur-xl sm:-mx-5 sm:px-5 lg:-mx-7 lg:px-7">
              <TabsList className="flex h-auto w-full justify-start gap-1.5 overflow-x-auto rounded-2xl bg-muted/60 p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {tabs.map(({ value, label, icon: Icon }) => (
                  <TabsTrigger
                    key={value}
                    value={value}
                    className="flex h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-xs font-semibold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:px-4 sm:text-sm"
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>

            {/* DATA SAVER */}
            <TabsContent value="datasaver" className="mt-0 space-y-4">
              <SettingGroup
                title="Data Saver"
                description="Control how WizChat uses your internet data"
                icon={Zap}
              >
                <div
                  className={`my-3 flex items-center gap-3 rounded-2xl border p-3.5 ${
                    isOnWifi
                      ? 'border-green-500/25 bg-green-500/[0.07]'
                      : 'border-yellow-500/25 bg-yellow-500/[0.07]'
                  }`}
                >
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                      isOnWifi
                        ? 'bg-green-500/10 text-green-600'
                        : 'bg-yellow-500/10 text-yellow-600'
                    }`}
                  >
                    {isOnWifi ? (
                      <Wifi className="h-5 w-5" />
                    ) : (
                      <WifiOff className="h-5 w-5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-foreground">
                      {isOnWifi ? 'Connected to Wi-Fi' : 'Using mobile data'}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {networkInfo.effectiveType || networkInfo.speed}
                      {networkInfo.downlink
                        ? ` · ${networkInfo.downlink} Mbps`
                        : ''}
                    </p>
                  </div>
                  <Badge variant="secondary" className="rounded-lg">
                    {isOnWifi ? 'Wi-Fi' : 'Cellular'}
                  </Badge>
                </div>

                <SettingRow
                  icon={Zap}
                  title="Enable Data Saver"
                  description={
                    dataSaverSettings.enabled
                      ? 'Data-saving restrictions are active'
                      : 'Reduce background media usage'
                  }
                >
                  <Switch
                    checked={dataSaverSettings.enabled}
                    onCheckedChange={(checked) =>
                      updateDataSaverSettings({ enabled: checked })
                    }
                  />
                </SettingRow>
              </SettingGroup>

              <SettingGroup
                title="Video and Reels"
                description="Choose when videos should play and load"
                icon={Video}
              >
                <SettingRow
                  title="Autoplay on Wi-Fi"
                  description="Automatically play videos on Wi-Fi"
                >
                  <Switch
                    checked={dataSaverSettings.autoplayOnWifi}
                    onCheckedChange={(checked) =>
                      updateDataSaverSettings({ autoplayOnWifi: checked })
                    }
                    disabled={dataSaverSettings.enabled}
                  />
                </SettingRow>
                <Separator />
                <SettingRow
                  title="Autoplay on mobile data"
                  description="Videos can use significant mobile data"
                >
                  <Switch
                    checked={dataSaverSettings.autoplayOnCellular}
                    onCheckedChange={(checked) =>
                      updateDataSaverSettings({
                        autoplayOnCellular: checked,
                      })
                    }
                    disabled={dataSaverSettings.enabled}
                  />
                </SettingRow>
                <Separator />
                <SettingRow
                  title="Preload videos"
                  description="Prepare upcoming videos before watching"
                >
                  <Switch
                    checked={dataSaverSettings.preloadVideos}
                    onCheckedChange={(checked) =>
                      updateDataSaverSettings({ preloadVideos: checked })
                    }
                    disabled={dataSaverSettings.enabled}
                  />
                </SettingRow>
                <Separator />
                <div className="space-y-2 py-3.5">
                  <Label className="text-sm font-semibold">
                    Video quality
                  </Label>
                  <Select
                    value={dataSaverSettings.videoQuality}
                    onValueChange={(value: any) =>
                      updateDataSaverSettings({ videoQuality: value })
                    }
                    disabled={dataSaverSettings.enabled}
                  >
                    <SelectTrigger className="h-12 rounded-2xl bg-muted/30">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">
                        Auto · Based on network
                      </SelectItem>
                      <SelectItem value="1080p">
                        High · 1080p
                      </SelectItem>
                      <SelectItem value="720p">
                        Medium · 720p
                      </SelectItem>
                      <SelectItem value="480p">
                        Low · 480p
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </SettingGroup>

              <SettingGroup
                title="Image and Media Downloads"
                description="Manage automatic media downloads"
                icon={Image}
              >
                <SettingRow
                  title="Auto-download on Wi-Fi"
                  description="Download media automatically on Wi-Fi"
                >
                  <Switch
                    checked={dataSaverSettings.autoDownloadOnWifi}
                    onCheckedChange={(checked) =>
                      updateDataSaverSettings({
                        autoDownloadOnWifi: checked,
                      })
                    }
                  />
                </SettingRow>
                <Separator />
                <SettingRow
                  title="Auto-download on mobile data"
                  description="May use your mobile data allowance"
                >
                  <Switch
                    checked={dataSaverSettings.autoDownloadOnCellular}
                    onCheckedChange={(checked) =>
                      updateDataSaverSettings({
                        autoDownloadOnCellular: checked,
                      })
                    }
                  />
                </SettingRow>
              </SettingGroup>

              <SettingGroup
                title="Cache and Storage"
                description="Manage media stored on this device"
                icon={HardDrive}
              >
                <div className="my-3 rounded-2xl bg-muted/50 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        Cached media
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Available for replay without downloading again
                      </p>
                    </div>
                    <p className="text-lg font-extrabold tabular-nums text-foreground">
                      {(cacheSize / 1024 / 1024).toFixed(1)}
                      <span className="ml-1 text-xs font-semibold text-muted-foreground">
                        MB
                      </span>
                    </p>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-background">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{
                        width: `${Math.min(
                          (cacheSize / (200 * 1024 * 1024)) * 100,
                          100
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Storage display is an estimate of cached media.
                  </p>
                </div>
                <Button
                  variant="outline"
                  className="mb-3 h-12 w-full rounded-2xl"
                  onClick={handleClearMediaCache}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Clear Media Cache
                </Button>
              </SettingGroup>

              {dataSaverSettings.enabled && (
                <div className="rounded-[22px] border border-primary/20 bg-primary/[0.06] p-4">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-primary" />
                    <p className="text-sm font-bold text-foreground">
                      Data Saver is active
                    </p>
                  </div>
                  <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
                    <li>• Videos may require a tap to play.</li>
                    <li>• Video quality is reduced where supported.</li>
                    <li>• Video preloading is disabled.</li>
                    <li>• Media downloads follow your data settings.</li>
                  </ul>
                </div>
              )}
            </TabsContent>

            {/* HELP */}
            <TabsContent value="help" className="mt-0 space-y-4">
              <SettingGroup
                title="Help and Support"
                description="We're here to help you with WizChat"
                icon={CircleHelp}
              >
                <div className="py-2">
                  <ActionRow
                    icon={MessageCircle}
                    title="Contact Support"
                    description="Talk to the WizChat support team"
                    onClick={() => setShowContactDialog(true)}
                  />
                  <Separator />
                  <ActionRow
                    icon={HelpCircle}
                    title="Frequently Asked Questions"
                    description="Find answers to common questions"
                    onClick={() =>
                      toast({
                        title: 'FAQs',
                        description:
                          'The FAQ section is not available yet.',
                      })
                    }
                  />
                </div>
              </SettingGroup>

              <SettingGroup
                title="Report a Problem"
                description="Tell us about an issue you are experiencing"
                icon={AlertTriangle}
              >
                <div className="space-y-3 py-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="problem" className="text-sm font-semibold">
                      Describe the problem
                    </Label>
                    <Textarea
                      id="problem"
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      placeholder="What happened? Include any useful details..."
                      className="min-h-[120px] resize-none rounded-2xl bg-muted/30 text-sm"
                    />
                  </div>
                  <Input
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="Additional details (optional)"
                    className="h-12 rounded-2xl bg-muted/30"
                  />
                  <Button
                    onClick={handleReportProblem}
                    className="h-12 w-full rounded-2xl font-bold"
                  >
                    <Mail className="mr-2 h-4 w-4" />
                    Send Report
                  </Button>
                </div>
              </SettingGroup>
            </TabsContent>

            {/* SAFETY */}
            <TabsContent value="safety" className="mt-0 space-y-4">
              <SettingGroup
                title="Safety and Reporting"
                description="Help keep WizChat safe for everyone"
                icon={Shield}
              >
                <div className="py-2">
                  <ActionRow
                    icon={AlertTriangle}
                    title="Report a User"
                    description="Report inappropriate behaviour"
                    destructive
                    onClick={() => {
                      const today = new Date().toLocaleDateString('en-GB');
                      const subject = 'WizChat User Report';
                      const body = `${
                        user?.name || 'A user'
                      } would like to report someone on ${today}.\n\nReporter: ${
                        user?.email || 'Unknown'
                      }`;

                      window.location.href = `mailto:wisdomkpehorjnr@gmail.com?subject=${encodeURIComponent(
                        subject
                      )}&body=${encodeURIComponent(body)}`;
                    }}
                  />
                  <Separator />
                  <ActionRow
                    icon={Shield}
                    title="Blocked Users"
                    description="Manage people you have blocked"
                    onClick={() =>
                      toast({
                        title: 'Blocked Users',
                        description:
                          'Open a conversation and use its block option to manage blocked users.',
                      })
                    }
                  />
                </div>
              </SettingGroup>

              <SettingGroup
                title="Safety Guide"
                description="A few important ways to protect yourself"
                icon={ShieldCheck}
              >
                <div className="space-y-3 py-4">
                  {[
                    'Never share sensitive personal information with strangers.',
                    'Report suspicious behaviour when you encounter it.',
                    'Use a strong and unique password.',
                    'Enable an additional account security option.',
                    'Be careful with unknown links and suspicious messages.',
                  ].map((item) => (
                    <div key={item} className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Check className="h-3.5 w-3.5" />
                      </div>
                      <p className="text-sm leading-relaxed text-foreground/90">
                        {item}
                      </p>
                    </div>
                  ))}
                </div>
              </SettingGroup>
            </TabsContent>

            {/* LANGUAGE */}
            <TabsContent value="language" className="mt-0 space-y-4">
              <SettingGroup
                title="Language"
                description="Choose the language used throughout the app"
                icon={Globe}
              >
                <div className="space-y-2 py-4">
                  <Label htmlFor="language" className="text-sm font-semibold">
                    App Language
                  </Label>
                  <Select value={language} onValueChange={setLanguage}>
                    <SelectTrigger
                      id="language"
                      className="h-12 rounded-2xl bg-muted/30"
                    >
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
              </SettingGroup>

              <SettingGroup
                title="Accessibility"
                description="Adjust how content appears on your screen"
                icon={Type}
              >
                <div className="space-y-4 py-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">Font Size</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Adjust the overall app text size
                      </p>
                    </div>
                    <Badge variant="secondary" className="rounded-xl px-3 py-1">
                      {fontSize[0]}px
                    </Badge>
                  </div>
                  <Slider
                    value={fontSize}
                    onValueChange={setFontSize}
                    min={12}
                    max={24}
                    step={1}
                    className="py-2"
                  />
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Smaller</span>
                    <span>Larger</span>
                  </div>
                  <Separator />
                  <SettingRow
                    title="High Contrast"
                    description="Make interface elements easier to distinguish"
                  >
                    <Switch
                      checked={highContrast}
                      onCheckedChange={setHighContrast}
                    />
                  </SettingRow>
                  <Button
                    onClick={handleSaveSettings}
                    className="h-12 w-full rounded-2xl font-bold"
                  >
                    Save Preferences
                  </Button>
                </div>
              </SettingGroup>
            </TabsContent>

            {/* NOTIFICATIONS */}
            <TabsContent value="notifications" className="mt-0 space-y-4">
              <SettingGroup
                title="Notifications"
                description="Control how WizChat alerts you"
                icon={Bell}
              >
                <div className="py-2">
                  <SettingRow
                    icon={Bell}
                    title="Master Notifications"
                    description="Turn notification preferences on or off"
                  >
                    <Switch
                      checked={notifications}
                      onCheckedChange={setNotifications}
                    />
                  </SettingRow>
                  <Separator />
                  <SettingRow
                    icon={Volume2}
                    title="Notification Sound"
                    description="Play a sound when notifications arrive"
                  >
                    <Switch
                      checked={soundEnabled}
                      onCheckedChange={setSoundEnabled}
                      disabled={!notifications}
                    />
                  </SettingRow>
                  <Separator />
                  <SettingRow
                    icon={Vibrate}
                    title="Vibration"
                    description="Vibrate when notifications arrive"
                  >
                    <Switch
                      checked={vibrationEnabled}
                      onCheckedChange={setVibrationEnabled}
                      disabled={!notifications}
                    />
                  </SettingRow>
                </div>
              </SettingGroup>

              <SettingGroup
                title="Mute Conversations"
                description="Choose a mute duration for conversations"
                icon={MessageCircle}
              >
                <div className="grid grid-cols-3 gap-2 py-4">
                  {['8 hours', '1 day', '1 week'].map((duration) => (
                    <Button
                      key={duration}
                      variant="outline"
                      className="h-11 rounded-2xl px-2 text-xs font-semibold"
                      onClick={() =>
                        toast({
                          title: 'Mute Conversations',
                          description:
                            'Conversation muting is not connected to this setting yet.',
                        })
                      }
                    >
                      {duration}
                    </Button>
                  ))}
                </div>
              </SettingGroup>

              <Button
                onClick={handleSaveSettings}
                className="h-12 w-full rounded-2xl font-bold"
              >
                Save Notification Settings
              </Button>
            </TabsContent>

            {/* PRIVACY */}
            <TabsContent value="privacy" className="mt-0 space-y-4">
              <SettingGroup
                title="Privacy"
                description="Choose how other people can interact with you"
                icon={Lock}
              >
                <div className="space-y-2 py-4">
                  <Label className="text-sm font-semibold">
                    Who can message me?
                  </Label>
                  <Select
                    value={messagePermission}
                    onValueChange={setMessagePermission}
                  >
                    <SelectTrigger className="h-12 rounded-2xl bg-muted/30">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="everyone">Everyone</SelectItem>
                      <SelectItem value="contacts">
                        Contacts Only
                      </SelectItem>
                      <SelectItem value="nobody">Nobody</SelectItem>
                    </SelectContent>
                  </Select>
                  <Separator />
                  <SettingRow
                    icon={Eye}
                    title="Hide Online Status"
                    description="Other people won't see when you're active"
                  >
                    <Switch
                      checked={hideOnlineStatus}
                      onCheckedChange={setHideOnlineStatus}
                    />
                  </SettingRow>
                </div>
              </SettingGroup>

              <SettingGroup
                title="Storage and History"
                description="Manage local data on this device"
                icon={Database}
              >
                <div className="py-2">
                  <ActionRow
                    icon={Trash2}
                    title="Clear Search History"
                    description="Search history management"
                    onClick={() =>
                      toast({
                        title: 'Search History',
                        description:
                          'Search history clearing is not connected to this setting yet.',
                      })
                    }
                  />
                  <Separator />
                  <ActionRow
                    icon={HardDrive}
                    title="Clear Media Cache"
                    description="Remove downloaded media from this device"
                    onClick={handleClearMediaCache}
                  />
                </div>
              </SettingGroup>

              <Button
                onClick={handleSaveSettings}
                className="h-12 w-full rounded-2xl font-bold"
              >
                Save Privacy Settings
              </Button>
            </TabsContent>

            {/* ACCOUNT */}
            <TabsContent value="account" className="mt-0 space-y-4">
              <SettingGroup
                title="Account Security"
                description="Keep your account protected"
                icon={ShieldCheck}
              >
                <div className="space-y-3 py-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="new-password" className="text-sm font-semibold">
                      New Password
                    </Label>
                    <Input
                      id="new-password"
                      type="password"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="h-12 rounded-2xl bg-muted/30"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="confirm-password"
                      className="text-sm font-semibold"
                    >
                      Confirm Password
                    </Label>
                    <Input
                      id="confirm-password"
                      type="password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm new password"
                      className="h-12 rounded-2xl bg-muted/30"
                    />
                  </div>
                  <Button
                    onClick={handlePasswordUpdate}
                    disabled={updatingPassword}
                    className="h-12 w-full rounded-2xl font-bold"
                  >
                    {updatingPassword ? 'Updating...' : 'Update Password'}
                  </Button>
                </div>

                <Separator />

                <div className="py-3">
                  <SettingRow
                    icon={Lock}
                    title="Two-Factor Authentication"
                    description="Add another layer of security"
                  >
                    <Badge
                      variant={twoFactorEnabled ? 'default' : 'secondary'}
                      className="rounded-xl"
                    >
                      {twoFactorEnabled ? 'Enabled' : 'Disabled'}
                    </Badge>
                  </SettingRow>
                  <Button
                    variant="outline"
                    className="h-12 w-full rounded-2xl"
                    onClick={() => {
                      if (!user?.id) return;

                      if (twoFactorEnabled) {
                        import('@/features/passcode/passcodeStore').then(
                          ({ passcode }) => {
                            passcode.disable(user.id);
                            setTwoFactorEnabled(false);
                            toast({ title: '2FA disabled' });
                          }
                        );
                      } else {
                        setShowPasscodeSetup(true);
                      }
                    }}
                  >
                    {twoFactorEnabled
                      ? 'Disable Two-Factor Authentication'
                      : 'Set Up Two-Factor Authentication'}
                  </Button>
                </div>
              </SettingGroup>

              <SettingGroup
                title="Active Sessions"
                description="Manage where your account is signed in"
                icon={Smartphone}
              >
                <div className="py-2">
                  <ActionRow
                    icon={LogOut}
                    title="Log Out of All Devices"
                    description="Sign out from all active sessions"
                    onClick={() => setShowLogoutDialog(true)}
                  />
                </div>
              </SettingGroup>

              <SettingGroup
                title="Danger Zone"
                description="Actions that affect your account"
                icon={AlertTriangle}
              >
                <div className="py-2">
                  <ActionRow
                    icon={Trash2}
                    title="Delete My Account"
                    description="Request permanent account deletion"
                    destructive
                    onClick={() => setShowDeleteDialog(true)}
                  />
                </div>
              </SettingGroup>
            </TabsContent>

            {/* APPEARANCE */}
            <TabsContent value="appearance" className="mt-0 space-y-4">
              <SettingGroup
                title="Themes"
                description="Choose the look and feel of WizChat"
                icon={Palette}
              >
                <div className="py-4">
                  <ThemeSelector />
                </div>
              </SettingGroup>

              <SettingGroup
                title="Typography"
                description="Customize the font used in the app"
                icon={Type}
              >
                <div className="py-4">
                  <FontSelector />
                </div>
              </SettingGroup>
            </TabsContent>

            {/* ABOUT */}
            <TabsContent value="about" className="mt-0 space-y-4">
              <SettingGroup
                title="WizChat"
                description="Your social world, all in one place"
                icon={Info}
              >
                <div className="grid grid-cols-2 gap-3 py-4">
                  <div className="rounded-2xl bg-muted/50 p-4">
                    <p className="text-xs text-muted-foreground">Version</p>
                    <p className="mt-1 text-lg font-extrabold text-foreground">
                      1.0.0
                    </p>
                  </div>
                  <div className="rounded-2xl bg-muted/50 p-4">
                    <p className="text-xs text-muted-foreground">Build</p>
                    <p className="mt-1 text-lg font-extrabold text-foreground">
                      2025.01.20
                    </p>
                  </div>
                </div>
              </SettingGroup>

              <SettingGroup
                title="Help WizChat Grow"
                description="Share the app with people you know"
                icon={Star}
              >
                <div className="py-2">
                  <ActionRow
                    icon={Share2}
                    title="Share WizChat"
                    description="Invite friends to join you"
                    onClick={handleShareApp}
                  />
                  <Separator />
                  <ActionRow
                    icon={Star}
                    title="Rate WizChat"
                    description="Help us improve the app"
                    onClick={() =>
                      toast({
                        title: 'Thank you',
                        description:
                          'App store rating link has not been configured yet.',
                      })
                    }
                  />
                </div>
              </SettingGroup>

              <SettingGroup
                title="Send Feedback"
                description="Your feedback helps us improve WizChat"
                icon={MessageCircle}
              >
                <div className="space-y-3 py-4">
                  <Textarea
                    value={feedbackText}
                    onChange={(e) => setFeedbackText(e.target.value)}
                    placeholder="Tell us what you think about WizChat..."
                    className="min-h-[120px] resize-none rounded-2xl bg-muted/30"
                  />
                  <Button
                    onClick={handleSubmitFeedback}
                    className="h-12 w-full rounded-2xl font-bold"
                  >
                    Send Feedback
                  </Button>
                </div>
              </SettingGroup>
            </TabsContent>
          </Tabs>
        </div>
      </main>

      {/* Account deletion confirmation */}
      <ConfirmationDialog
        open={showDeleteDialog}
        onOpenChange={setShowDeleteDialog}
        onConfirm={handleDeleteAccount}
        title="Delete Account"
        description="Are you sure you want to request account deletion? This action cannot be completed from this screen alone. Contact support for the account deletion process."
        confirmText="Continue"
        variant="destructive"
      />

      {/* Logout confirmation */}
      <ConfirmationDialog
        open={showLogoutDialog}
        onOpenChange={setShowLogoutDialog}
        onConfirm={handleLogoutAllDevices}
        title="Log Out of All Devices"
        description="This will sign out all active sessions for your account. You may need to sign in again on your other devices."
        confirmText="Log Out"
      />

      {/* Support contact dialog */}
      <Dialog open={showContactDialog} onOpenChange={setShowContactDialog}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-[26px] border-border/60 p-5">
          <DialogHeader>
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <MessageCircle className="h-6 w-6" />
            </div>
            <DialogTitle className="text-lg font-extrabold">
              Contact Support
            </DialogTitle>
            <DialogDescription className="text-sm leading-relaxed">
              Choose how you would like to reach the WizChat support team.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2 pt-3">
            <Button
              variant="outline"
              className="h-12 justify-start rounded-2xl"
              onClick={openSupportPhone}
            >
              <Phone className="mr-3 h-4 w-4 text-primary" />
              Call Support
              <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
            </Button>
            <Button
              className="h-12 justify-start rounded-2xl"
              onClick={openSupportEmail}
            >
              <Mail className="mr-3 h-4 w-4" />
              Email Support
              <ChevronRight className="ml-auto h-4 w-4" />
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
