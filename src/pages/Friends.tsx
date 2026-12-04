import VerifiedBadge from '@/components/VerifiedBadge';
import { useMemo, useState, useEffect, useRef, type ElementType } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Avatar,
  AvatarFallback,
  AvatarImage as RawAvatarImage,
} from '@/components/ui/avatar';
import { useImageCache } from '@/hooks/useImageCache';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Search,
  UserPlus,
  UserMinus,
  Users,
  Clock,
  Check,
  X,
  UserCheck,
  UserRound,
  MessageSquareText,
  WifiOff,
  UserRoundPlus,
  RefreshCw,
  MoreHorizontal,
  ChevronRight,
} from 'lucide-react';
import { Friend, User } from '@/types';
import { dataService } from '@/services/dataService';
import { ProfileService } from '@/services/profileService';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useCache } from '@/hooks/useCache';
import { useTabCache } from '@/hooks/useTabCache';
import ConfirmationDialog from '@/components/ui/confirmation-dialog';
import { supabase } from '@/integrations/supabase/client';

const AvatarImage = ({ src }: { src?: string }) => {
  const { cachedUrl } = useImageCache(src || undefined);
  return <RawAvatarImage src={cachedUrl || src} />;
};

const FRIENDS_CACHE_KEY = 'wizchat_friends_cache';

const friendsStore = {
  friends: [] as Friend[],
  lastFetchTime: 0,
};

const saveFriendsToCache = (friends: Friend[]) => {
  try {
    localStorage.setItem(
      FRIENDS_CACHE_KEY,
      JSON.stringify({
        data: friends,
        timestamp: Date.now(),
      })
    );

    friendsStore.friends = friends;
    friendsStore.lastFetchTime = Date.now();
  } catch {}
};

/* ------------------------------------------------------------------ */
/* Native surface language — semantic tokens only.                     */
/* ------------------------------------------------------------------ */

const GROUP_SURFACE =
  'overflow-hidden rounded-3xl bg-card ring-1 ring-inset ring-border/40';

const PersonAvatar = ({
  person,
  size = 48,
}: {
  person: User;
  size?: number;
}) => (
  <Avatar
    className="shrink-0 ring-1 ring-border/40"
    style={{ width: size, height: size }}
  >
    <AvatarImage src={person.avatar} />
    <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">
      {person.name?.charAt(0)?.toUpperCase() || '?'}
    </AvatarFallback>
  </Avatar>
);

const EmptyState = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: ElementType;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) => (
  <div className="wiz-rise flex min-h-[240px] w-full flex-col items-center justify-center rounded-3xl bg-card px-6 py-10 text-center ring-1 ring-inset ring-border/40">
    <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
      <Icon className="h-7 w-7" strokeWidth={1.8} />
    </div>

    <h3 className="text-[17px] font-extrabold tracking-tight text-foreground">
      {title}
    </h3>

    <p className="mt-1.5 max-w-[17rem] text-[13.5px] leading-relaxed text-muted-foreground">
      {description}
    </p>

    {actionLabel && onAction && (
      <Button
        onClick={onAction}
        className="mt-5 h-10 rounded-full px-6 text-[13px] font-bold shadow-sm shadow-primary/25 transition-transform duration-150 active:scale-95"
      >
        {actionLabel}
      </Button>
    )}
  </div>
);

const RowSkeleton = ({ delay }: { delay: number }) => (
  <div
    className="wiz-rise flex items-center gap-3 rounded-3xl bg-card p-3.5 ring-1 ring-inset ring-border/40"
    style={{ animationDelay: `${delay}ms` }}
  >
    <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
    <div className="min-w-0 flex-1 space-y-2">
      <Skeleton className="h-3.5 w-2/5 rounded-full" />
      <Skeleton className="h-3 w-1/4 rounded-full" />
    </div>
    <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
  </div>
);

type FriendsTab = 'friends' | 'pending' | 'sent';

const TAB_ORDER: FriendsTab[] = ['friends', 'pending', 'sent'];

const Friends = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const localStorageFriends = useMemo((): Friend[] => {
    try {
      const raw = localStorage.getItem('friends-list');
      if (!raw) return [];

      const parsed = JSON.parse(raw) as { data?: Friend[] };
      return Array.isArray(parsed?.data) ? parsed.data : [];
    } catch {
      return [];
    }
  }, []);

  const {
    cachedData: tabCachedFriends,
    cacheData: cacheTabFriends,
  } = useTabCache({
    tabId: 'friends-tab',
    enabled: true,
    ttl: 30 * 60 * 1000,
    onStatusChange: (status) => {
      console.debug(`[Friends] Cache status: ${status}`);
    },
  });

  const {
    cachedData: cachedFriends,
    setCache: setCachedFriends,
  } = useCache<Friend[]>({
    key: 'friends-list',
    ttl: 365 * 24 * 60 * 60 * 1000,
  });

  const initialFriends =
    tabCachedFriends || cachedFriends || localStorageFriends;

  const [friends, setFriends] = useState<Friend[]>(initialFriends);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [loading, setLoading] = useState(initialFriends.length === 0);
  const [searchLoading, setSearchLoading] = useState(false);

  const [followingStates, setFollowingStates] = useState<Record<string, boolean>>(() => {
    try {
      const cached = localStorage.getItem('wizchat_follow_states');
      return cached ? JSON.parse(cached) : {};
    } catch {
      return {};
    }
  });

  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  const [confirmRemove, setConfirmRemove] = useState<{
    friendId: string;
    friendUser: User;
  } | null>(null);

  const [openingChatId, setOpeningChatId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<FriendsTab>('friends');
  const [condensed, setCondensed] = useState(false);
  const [actionSheet, setActionSheet] = useState<{
    friendId: string;
    friendUser: User;
  } | null>(null);

  const hasLoadedRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tabCachedFriends) {
      setFriends(tabCachedFriends);
      setLoading(false);
    }
  }, [tabCachedFriends]);

  useEffect(() => {
    if (cachedFriends) {
      setFriends(cachedFriends);
      setLoading(false);
    }
  }, [cachedFriends]);

  useEffect(() => {
    if (!user || hasLoadedRef.current) return;

    if (
      (tabCachedFriends && tabCachedFriends.length > 0) ||
      (cachedFriends && cachedFriends.length > 0) ||
      localStorageFriends.length > 0
    ) {
      setLoading(false);
      hasLoadedRef.current = true;
      return;
    }

    hasLoadedRef.current = true;
    loadFriends(false);
  }, [user]);

  useEffect(() => {
    if (!user) return;

    const loadFollowStates = async () => {
      try {
        const { data } = await supabase
          .from('follows')
          .select('following_id')
          .eq('follower_id', user.id);

        if (data) {
          const states: Record<string, boolean> = {};

          data.forEach((follow) => {
            states[follow.following_id] = true;
          });

          setFollowingStates(states);

          try {
            localStorage.setItem(
              'wizchat_follow_states',
              JSON.stringify(states)
            );
          } catch {}
        }
      } catch {}
    };

    loadFollowStates();
  }, [user]);

  useEffect(() => {
    const delayedSearch = setTimeout(() => {
      if (searchTerm.trim()) {
        searchUsers();
      } else {
        setSearchResults([]);
      }
    }, 300);

    return () => clearTimeout(delayedSearch);
  }, [searchTerm]);

  useEffect(() => {
    const updateOnlineStatus = () => setIsOffline(!navigator.onLine);

    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);

    return () => {
      window.removeEventListener('online', updateOnlineStatus);
      window.removeEventListener('offline', updateOnlineStatus);
    };
  }, []);

  // Condense the native app bar on real vertical scroll.
  useEffect(() => {
    const handleScroll = (event: Event) => {
      const target = event.target;
      let top = 0;

      if (target instanceof HTMLElement) {
        if (target.scrollHeight <= target.clientHeight + 4) return;
        top = target.scrollTop;
      } else {
        top = window.scrollY || document.documentElement.scrollTop || 0;
      }

      setCondensed(top > 20);
    };

    document.addEventListener('scroll', handleScroll, {
      passive: true,
      capture: true,
    });

    return () => {
      document.removeEventListener('scroll', handleScroll, true);
    };
  }, []);

  // Lock body scroll + close on Escape while the action sheet is open.
  useEffect(() => {
    if (!actionSheet) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActionSheet(null);
    };

    window.addEventListener('keydown', handleKey);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [actionSheet]);

  const loadFriends = async (silent = false) => {
    if (!user) return;

    try {
      if (!silent) setLoading(true);

      const userFriends = await dataService.getFriends();

      setFriends(userFriends);
      saveFriendsToCache(userFriends);
      setCachedFriends(userFriends);
      cacheTabFriends(userFriends);
    } catch (error) {
      console.error('Error loading friends:', error);

      if (!silent && friendsStore.friends.length === 0 && navigator.onLine) {
        toast({
          title: 'Error',
          description: 'Failed to load friends',
          variant: 'destructive',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const searchUsers = async () => {
    if (!searchTerm.trim()) return;

    try {
      setSearchLoading(true);

      const users = await dataService.searchUsers(searchTerm);

      const filteredUsers = users.filter(
        (searchUser) =>
          searchUser.id !== user?.id &&
          !friends.some(
            (friend) =>
              friend.requester.id === searchUser.id ||
              friend.addressee.id === searchUser.id
          )
      );

      setSearchResults(filteredUsers);
    } catch (error) {
      console.error('Error searching users:', error);

      if (!navigator.onLine) return;

      toast({
        title: 'Error',
        description: 'Failed to search users',
        variant: 'destructive',
      });
    } finally {
      setSearchLoading(false);
    }
  };

  const sendFriendRequest = async (userId: string) => {
    try {
      await dataService.sendFriendRequest(userId);

      toast({
        title: 'Success',
        description: 'Friend request sent!',
      });

      setSearchResults((previous) =>
        previous.filter((searchUser) => searchUser.id !== userId)
      );
    } catch (error) {
      console.error('Error sending friend request:', error);

      toast({
        title: 'Error',
        description: 'Failed to send friend request',
        variant: 'destructive',
      });
    }
  };

  const acceptFriendRequest = async (friendId: string) => {
    try {
      await dataService.acceptFriendRequest(friendId);

      toast({
        title: 'Success',
        description: 'Friend request accepted!',
      });

      loadFriends();
    } catch (error) {
      console.error('Error accepting friend request:', error);

      toast({
        title: 'Error',
        description: 'Failed to accept friend request',
        variant: 'destructive',
      });
    }
  };

  const handleFollowToggle = async (
    userId: string,
    currentlyFollowing: boolean
  ) => {
    const newState = !currentlyFollowing;

    setFollowingStates((previous) => {
      const updated = { ...previous, [userId]: newState };

      try {
        localStorage.setItem('wizchat_follow_states', JSON.stringify(updated));
      } catch {}

      return updated;
    });

    try {
      if (currentlyFollowing) {
        await ProfileService.unfollowUser(userId);

        toast({
          title: 'Unfollowed',
          description: 'You are no longer following this user',
        });
      } else {
        await ProfileService.followUser(userId);

        toast({
          title: 'Following',
          description: 'You are now following this user!',
        });
      }
    } catch (error) {
      console.error('Error toggling follow:', error);

      setFollowingStates((previous) => {
        const reverted = { ...previous, [userId]: currentlyFollowing };

        try {
          localStorage.setItem(
            'wizchat_follow_states',
            JSON.stringify(reverted)
          );
        } catch {}

        return reverted;
      });

      toast({
        title: 'Error',
        description: 'Failed to update follow status',
        variant: 'destructive',
      });
    }
  };

  const handleRemoveFriend = async (
    friendId: string,
    friendUser: User
  ) => {
    try {
      await dataService.unfriend(friendId);

      const hiddenUsers = JSON.parse(
        localStorage.getItem('hidden-chat-users') || '[]'
      );

      if (!hiddenUsers.includes(friendUser.id)) {
        hiddenUsers.push(friendUser.id);

        localStorage.setItem(
          'hidden-chat-users',
          JSON.stringify(hiddenUsers)
        );
      }

      if (followingStates[friendUser.id]) {
        try {
          await ProfileService.unfollowUser(friendUser.id);
        } catch {}

        setFollowingStates((previous) => {
          const updated = { ...previous, [friendUser.id]: false };

          try {
            localStorage.setItem(
              'wizchat_follow_states',
              JSON.stringify(updated)
            );
          } catch {}

          return updated;
        });
      }

      toast({
        title: 'Removed',
        description: `${friendUser.name} has been removed from your friends and chat list.`,
      });

      loadFriends();

      window.dispatchEvent(new CustomEvent('chatListUpdate'));
    } catch (error) {
      console.error('Error removing friend:', error);

      toast({
        title: 'Error',
        description: 'Failed to remove user',
        variant: 'destructive',
      });
    }

    setConfirmRemove(null);
  };

  const openChat = async (friendUser: User) => {
    if (!user?.id || openingChatId) return;

    setOpeningChatId(friendUser.id);

    try {
      const { data: chatId, error } = await supabase.rpc(
        'get_or_create_direct_chat',
        {
          p_other_user_id: friendUser.id,
        }
      );

      if (error) throw error;

      navigate('/chat');

      setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('openChatWithUser', {
            detail: {
              userId: friendUser.id,
              chatId,
            },
          })
        );
      }, 300);
    } catch (error) {
      console.error('Error opening chat:', error);

      toast({
        title: 'Error',
        description: "Couldn't open the chat. Please try again.",
        variant: 'destructive',
      });
    } finally {
      setOpeningChatId(null);
    }
  };

  const acceptedFriends = friends.filter(
    (friend) => friend.status === 'accepted'
  );

  const pendingRequests = friends.filter(
    (friend) =>
      friend.status === 'pending' &&
      friend.addressee.id === user?.id
  );

  const sentRequests = friends.filter(
    (friend) =>
      friend.status === 'pending' &&
      friend.requester.id === user?.id
  );

  const getFriendUser = (friend: Friend) =>
    friend.requester.id === user?.id
      ? friend.addressee
      : friend.requester;

  // iOS-style alphabetical grouping for the friends list.
  const friendGroups = useMemo(() => {
    const groups = new Map<string, Friend[]>();

    const sorted = [...acceptedFriends].sort((a, b) =>
      (getFriendUser(a).name || '').localeCompare(
        getFriendUser(b).name || ''
      )
    );

    sorted.forEach((friend) => {
      const first = (getFriendUser(friend).name || '')
        .trim()
        .charAt(0)
        .toUpperCase();

      const key = /[A-Z]/.test(first) ? first : '#';
      const bucket = groups.get(key) || [];
      bucket.push(friend);
      groups.set(key, bucket);
    });

    return Array.from(groups.entries()).sort(([a], [b]) => {
      if (a === '#') return 1;
      if (b === '#') return -1;
      return a.localeCompare(b);
    });
  }, [friends, user?.id]);

  const isSearching = searchTerm.trim().length > 0;
  const activeIndex = Math.max(0, TAB_ORDER.indexOf(activeTab));
  const sheetFollowing = actionSheet
    ? Boolean(followingStates[actionSheet.friendUser.id])
    : false;

  return (
    <Layout>
      <style>{`
        @keyframes wizRise {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes wizSheetUp {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
        @keyframes wizScrimIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .wiz-rise {
          animation: wizRise 0.34s cubic-bezier(0.22, 1, 0.36, 1) backwards;
        }
        .wiz-sheet {
          animation: wizSheetUp 0.3s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .wiz-scrim {
          animation: wizScrimIn 0.2s ease;
        }
        @media (prefers-reduced-motion: reduce) {
          .wiz-rise, .wiz-sheet, .wiz-scrim { animation: none; }
        }
      `}</style>

      <main
        className="min-h-[100dvh] w-full overflow-x-hidden bg-background text-foreground antialiased"
        style={{
          WebkitTapHighlightColor: 'transparent',
          paddingBottom: 'calc(6.5rem + env(safe-area-inset-bottom, 0px))',
        }}
      >
        <Tabs
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as FriendsTab)}
          className="w-full"
        >
          {/* ---------------- Native app bar ---------------- */}
          <div
            className={`sticky top-0 z-30 bg-background/85 backdrop-blur-xl transition-[box-shadow,border-color] duration-300 ${
              condensed
                ? 'border-b border-border/50 shadow-[0_4px_20px_-12px_rgba(0,0,0,0.3)]'
                : 'border-b border-transparent'
            }`}
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
          >
            <div className="mx-auto w-full max-w-2xl px-4">
              <header className="flex select-none items-center justify-between gap-3 pb-2.5 pt-3">
                <div className="min-w-0">
                  <h1
                    className={`font-extrabold tracking-tight text-foreground transition-all duration-300 ${
                      condensed ? 'text-[19px] leading-6' : 'text-[28px] leading-8'
                    }`}
                  >
                    Friends
                  </h1>

                  <div
                    className={`overflow-hidden transition-all duration-300 ${
                      condensed ? 'max-h-0 opacity-0' : 'mt-1 max-h-6 opacity-100'
                    }`}
                  >
                    <p className="truncate text-xs font-medium text-muted-foreground">
                      {acceptedFriends.length} friends · {pendingRequests.length} requests
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {isOffline && (
                    <span className="flex h-8 items-center gap-1.5 rounded-full bg-muted px-2.5 text-[11px] font-bold text-muted-foreground">
                      <WifiOff className="h-3.5 w-3.5" />
                      Offline
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => loadFriends()}
                    disabled={loading || isOffline}
                    aria-label="Refresh friends"
                    className="flex h-10 w-10 touch-manipulation items-center justify-center rounded-full bg-muted/80 text-foreground/70 outline-none transition-transform duration-150 active:scale-90 focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-40"
                  >
                    <RefreshCw
                      className={`h-[18px] w-[18px] ${loading ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>
              </header>

              {/* Capsule search */}
              <div className="relative flex items-center pb-2.5">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-muted-foreground" />

                <Input
                  ref={searchInputRef}
                  placeholder="Search people"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  aria-label="Search people by name or username"
                  className="h-11 rounded-full border-0 bg-muted/70 pl-11 pr-11 text-[15px] shadow-none transition-[background-color,box-shadow] duration-200 focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-primary/25"
                />

                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setSearchResults([]);
                    }}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 touch-manipulation items-center justify-center rounded-full bg-muted-foreground/20 text-muted-foreground transition-transform duration-150 active:scale-90"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Sliding segmented control */}
              {!isSearching && (
                <TabsList className="relative mb-2.5 grid h-11 w-full grid-cols-3 rounded-full bg-muted/60 p-1">
                  <span
                    aria-hidden
                    className="absolute bottom-1 left-1 top-1 rounded-full bg-primary shadow-sm shadow-primary/30 transition-transform duration-300"
                    style={{
                      width: 'calc((100% - 8px) / 3)',
                      transform: `translateX(${activeIndex * 100}%)`,
                      transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                  />

                  {(
                    [
                      { key: 'friends', label: 'Friends', count: acceptedFriends.length },
                      { key: 'pending', label: 'Requests', count: pendingRequests.length },
                      { key: 'sent', label: 'Sent', count: sentRequests.length },
                    ] as const
                  ).map((tab) => {
                    const active = activeTab === tab.key;

                    return (
                      <TabsTrigger
                        key={tab.key}
                        value={tab.key}
                        className="relative z-10 flex h-full touch-manipulation items-center justify-center gap-1.5 rounded-full text-[13px] font-bold text-muted-foreground transition-colors duration-200 data-[state=active]:bg-transparent data-[state=active]:text-primary-foreground data-[state=active]:shadow-none"
                      >
                        <span className="truncate">{tab.label}</span>
                        <span
                          className={`rounded-full px-1.5 py-px text-[10px] font-extrabold tabular-nums ${
                            active
                              ? 'bg-primary-foreground/20 text-primary-foreground'
                              : 'bg-muted-foreground/15 text-muted-foreground'
                          }`}
                        >
                          {tab.count}
                        </span>
                      </TabsTrigger>
                    );
                  })}
                </TabsList>
              )}
            </div>
          </div>

          <div className="mx-auto w-full max-w-2xl px-4 pt-3">
            {/* Offline notice */}
            {isOffline && (
              <div className="wiz-rise mb-4 flex items-start gap-2.5 rounded-2xl bg-muted/60 p-3.5 ring-1 ring-inset ring-border/40">
                <WifiOff className="mt-px h-4 w-4 shrink-0 text-muted-foreground" />
                <p className="text-[13px] font-medium leading-snug text-muted-foreground">
                  You're offline. Your saved friends are still available.
                </p>
              </div>
            )}

            {/* ---------------- Search mode ---------------- */}
            {isSearching ? (
              <section className="w-full">
                <div className="mb-2.5 flex select-none items-center gap-2 px-1">
                  <h2 className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                    Results
                  </h2>

                  {searchLoading && (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-primary" />
                  )}
                </div>

                {searchLoading && searchResults.length === 0 ? (
                  <div className="space-y-2">
                    {[0, 1, 2].map((index) => (
                      <RowSkeleton key={index} delay={index * 60} />
                    ))}
                  </div>
                ) : searchResults.length > 0 ? (
                  <div className={GROUP_SURFACE}>
                    {searchResults.map((searchUser, index) => (
                      <div
                        key={searchUser.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => navigate(`/profile/${searchUser.username}`)}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget) return;
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            navigate(`/profile/${searchUser.username}`);
                          }
                        }}
                        className={`flex cursor-pointer touch-manipulation select-none items-center gap-3 px-3.5 py-3 outline-none transition-colors duration-150 active:bg-muted/50 focus-visible:bg-muted/40 ${
                          index !== searchResults.length - 1
                            ? 'border-b border-border/30'
                            : ''
                        }`}
                      >
                        <PersonAvatar person={searchUser} size={44} />

                        <div className="min-w-0 flex-1">
                          <h3 className="flex items-center truncate text-[15px] font-bold text-foreground">
                            <span className="truncate">{searchUser.name}</span>
                            {(searchUser as any)?.is_verified && (
                              <VerifiedBadge size={14} className="ml-1 shrink-0" />
                            )}
                          </h3>
                          <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                            @{searchUser.username}
                          </p>
                        </div>

                        <Button
                          onClick={(event) => {
                            event.stopPropagation();
                            sendFriendRequest(searchUser.id);
                          }}
                          size="sm"
                          className="h-9 shrink-0 rounded-full px-4 text-xs font-bold shadow-sm shadow-primary/25 transition-transform duration-150 active:scale-95"
                        >
                          <UserPlus className="mr-1 h-3.5 w-3.5" />
                          Add
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : !searchLoading ? (
                  <EmptyState
                    icon={Search}
                    title="No people found"
                    description="Try another name or username."
                    actionLabel="Clear search"
                    onAction={() => {
                      setSearchTerm('');
                      setSearchResults([]);
                    }}
                  />
                ) : null}
              </section>
            ) : (
              <>
                {/* ---------------- Friends ---------------- */}
                <TabsContent value="friends" className="mt-0 w-full space-y-4">
                  {/* Requests attention strip */}
                  {pendingRequests.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('pending')}
                      className="wiz-rise flex w-full touch-manipulation select-none items-center gap-3 rounded-3xl bg-primary/10 p-3.5 text-left ring-1 ring-inset ring-primary/15 outline-none transition-transform duration-150 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      <div className="flex shrink-0 -space-x-2.5">
                        {pendingRequests.slice(0, 3).map((request) => (
                          <Avatar
                            key={request.id}
                            className="h-10 w-10 ring-2 ring-card"
                          >
                            <AvatarImage src={request.requester.avatar} />
                            <AvatarFallback className="bg-primary/15 text-xs font-bold text-primary">
                              {request.requester.name?.charAt(0)?.toUpperCase() || '?'}
                            </AvatarFallback>
                          </Avatar>
                        ))}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-bold text-foreground">
                          {pendingRequests.length}{' '}
                          {pendingRequests.length === 1 ? 'friend request' : 'friend requests'}
                        </p>
                        <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                          Tap to review
                        </p>
                      </div>

                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <ChevronRight className="h-4 w-4" />
                      </span>
                    </button>
                  )}

                  {loading && !isOffline ? (
                    <div className="space-y-2">
                      {[...Array(6)].map((_, index) => (
                        <RowSkeleton key={index} delay={index * 60} />
                      ))}
                    </div>
                  ) : acceptedFriends.length > 0 ? (
                    <>
                      {friendGroups.map(([letter, group]) => (
                        <section key={letter}>
                          <h2 className="mb-1.5 select-none px-4 text-[12px] font-extrabold uppercase tracking-wider text-muted-foreground">
                            {letter}
                          </h2>

                          <div className={GROUP_SURFACE}>
                            {group.map((friend, index) => {
                              const friendUser = getFriendUser(friend);

                              return (
                                <div
                                  key={friend.id}
                                  role="button"
                                  tabIndex={0}
                                  aria-label={`View ${friendUser.name}'s profile`}
                                  onClick={() => navigate(`/profile/${friendUser.username}`)}
                                  onKeyDown={(event) => {
                                    if (event.target !== event.currentTarget) return;
                                    if (event.key === 'Enter' || event.key === ' ') {
                                      event.preventDefault();
                                      navigate(`/profile/${friendUser.username}`);
                                    }
                                  }}
                                  className={`flex cursor-pointer touch-manipulation select-none items-center gap-3 px-3.5 py-3 outline-none transition-colors duration-150 active:bg-muted/50 focus-visible:bg-muted/40 ${
                                    index !== group.length - 1
                                      ? 'border-b border-border/30'
                                      : ''
                                  }`}
                                >
                                  <PersonAvatar person={friendUser} />

                                  <div className="min-w-0 flex-1">
                                    <h3 className="flex items-center truncate text-[15px] font-bold leading-tight text-foreground">
                                      <span className="truncate">{friendUser.name}</span>
                                      {(friendUser as any)?.is_verified && (
                                        <VerifiedBadge size={14} className="ml-1 shrink-0" />
                                      )}
                                    </h3>

                                    <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                                      @{friendUser.username}
                                    </p>
                                  </div>

                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      size="icon"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        openChat(friendUser);
                                      }}
                                      disabled={openingChatId === friendUser.id}
                                      aria-label={`Message ${friendUser.name}`}
                                      className="h-9 w-9 shrink-0 rounded-full bg-primary/10 p-0 text-primary shadow-none ring-1 ring-inset ring-primary/15 transition-transform duration-150 hover:bg-primary/15 active:scale-90"
                                    >
                                      {openingChatId === friendUser.id ? (
                                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
                                      ) : (
                                        <MessageSquareText className="h-4 w-4" />
                                      )}
                                    </Button>

                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        setActionSheet({
                                          friendId: friend.id,
                                          friendUser,
                                        });
                                      }}
                                      aria-label={`More actions for ${friendUser.name}`}
                                      className="h-9 w-9 shrink-0 rounded-full bg-muted/70 p-0 text-muted-foreground shadow-none transition-transform duration-150 hover:bg-muted hover:text-foreground active:scale-90"
                                    >
                                      <MoreHorizontal className="h-4 w-4" />
                                    </Button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </section>
                      ))}

                      {acceptedFriends.length > 4 && (
                        <div className="flex select-none items-center justify-center gap-2.5 py-5 text-muted-foreground/70">
                          <span className="h-px w-8 rounded-full bg-border" />
                          <Check className="h-3.5 w-3.5" />
                          <span className="text-[11px] font-semibold">
                            You're all caught up
                          </span>
                          <span className="h-px w-8 rounded-full bg-border" />
                        </div>
                      )}
                    </>
                  ) : (
                    <EmptyState
                      icon={isOffline ? WifiOff : Users}
                      title={isOffline ? 'Your friends will appear here' : 'No friends yet'}
                      description={
                        isOffline
                          ? "Your saved friends will be available here. They'll refresh when you're back online."
                          : 'Search for people, send friend requests, and start building your circle.'
                      }
                      actionLabel={isOffline ? undefined : 'Find people'}
                      onAction={
                        isOffline
                          ? undefined
                          : () => searchInputRef.current?.focus()
                      }
                    />
                  )}
                </TabsContent>

                {/* ---------------- Incoming requests ---------------- */}
                <TabsContent value="pending" className="mt-0 w-full space-y-3">
                  {pendingRequests.length > 0 ? (
                    <div className={GROUP_SURFACE}>
                      {pendingRequests.map((request, index) => (
                        <div
                          key={request.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => navigate(`/profile/${request.requester.username}`)}
                          onKeyDown={(event) => {
                            if (event.target !== event.currentTarget) return;
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              navigate(`/profile/${request.requester.username}`);
                            }
                          }}
                          className={`flex cursor-pointer touch-manipulation select-none items-center gap-3 px-3.5 py-3 outline-none transition-colors duration-150 active:bg-muted/50 focus-visible:bg-muted/40 ${
                            index !== pendingRequests.length - 1
                              ? 'border-b border-border/30'
                              : ''
                          }`}
                        >
                          <PersonAvatar person={request.requester} />

                          <div className="min-w-0 flex-1">
                            <h3 className="flex items-center truncate text-[15px] font-bold leading-tight text-foreground">
                              <span className="truncate">
                                {request.requester.name}
                              </span>
                              {(request.requester as any)?.is_verified && (
                                <VerifiedBadge size={14} className="ml-1 shrink-0" />
                              )}
                            </h3>

                            <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                              @{request.requester.username}
                            </p>

                            <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                              <Clock className="h-3 w-3" />
                              Waiting for you
                            </span>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button
                              onClick={(event) => {
                                event.stopPropagation();
                                acceptFriendRequest(request.id);
                              }}
                              size="sm"
                              className="h-9 rounded-full px-4 text-xs font-bold shadow-sm shadow-primary/25 transition-transform duration-150 active:scale-95"
                            >
                              <Check className="mr-1 h-3.5 w-3.5" />
                              Accept
                            </Button>

                            <Button
                              variant="outline"
                              size="icon"
                              disabled
                              onClick={(event) => event.stopPropagation()}
                              aria-label="Decline request unavailable"
                              title="Decline unavailable"
                              className="h-9 w-9 shrink-0 rounded-full border-border/50 bg-muted/40 text-muted-foreground"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState
                      icon={Users}
                      title="No pending requests"
                      description="You're all caught up. New friend requests will show up here."
                    />
                  )}
                </TabsContent>

                {/* ---------------- Sent requests ---------------- */}
                <TabsContent value="sent" className="mt-0 w-full space-y-3">
                  {sentRequests.length > 0 ? (
                    <div className={GROUP_SURFACE}>
                      {sentRequests.map((request, index) => (
                        <div
                          key={request.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => navigate(`/profile/${request.addressee.username}`)}
                          onKeyDown={(event) => {
                            if (event.target !== event.currentTarget) return;
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              navigate(`/profile/${request.addressee.username}`);
                            }
                          }}
                          className={`flex cursor-pointer touch-manipulation select-none items-center gap-3 px-3.5 py-3 outline-none transition-colors duration-150 active:bg-muted/50 focus-visible:bg-muted/40 ${
                            index !== sentRequests.length - 1
                              ? 'border-b border-border/30'
                              : ''
                          }`}
                        >
                          <PersonAvatar person={request.addressee} />

                          <div className="min-w-0 flex-1">
                            <h3 className="flex items-center truncate text-[15px] font-bold leading-tight text-foreground">
                              <span className="truncate">
                                {request.addressee.name}
                              </span>
                              {(request.addressee as any)?.is_verified && (
                                <VerifiedBadge size={14} className="ml-1 shrink-0" />
                              )}
                            </h3>

                            <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                              @{request.addressee.username}
                            </p>
                          </div>

                          <Badge
                            variant="secondary"
                            className="shrink-0 rounded-full border-0 bg-muted px-2.5 py-1 text-[10px] font-bold text-muted-foreground"
                          >
                            <Clock className="mr-1 h-3 w-3" />
                            Pending
                          </Badge>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState
                      icon={UserRoundPlus}
                      title="No sent requests"
                      description="When you send a friend request, you'll be able to track it here."
                    />
                  )}
                </TabsContent>
              </>
            )}
          </div>
        </Tabs>
      </main>

      {/* ---------------- Native action sheet ---------------- */}
      {actionSheet && (
        <div
          className="wiz-scrim fixed inset-0 z-50 flex items-end justify-center bg-black/45"
          onClick={() => setActionSheet(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Actions for ${actionSheet.friendUser.name}`}
        >
          <div
            className="wiz-sheet w-full max-w-2xl rounded-t-[28px] bg-card px-4 pt-2.5 ring-1 ring-inset ring-border/40"
            style={{
              paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))',
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-muted-foreground/30" />

            <div className="mb-3 flex items-center gap-3 px-1">
              <PersonAvatar person={actionSheet.friendUser} size={44} />

              <div className="min-w-0 flex-1">
                <h3 className="flex items-center truncate text-[15px] font-bold text-foreground">
                  <span className="truncate">{actionSheet.friendUser.name}</span>
                  {(actionSheet.friendUser as any)?.is_verified && (
                    <VerifiedBadge size={14} className="ml-1 shrink-0" />
                  )}
                </h3>
                <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                  @{actionSheet.friendUser.username}
                </p>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl bg-muted/50 ring-1 ring-inset ring-border/30">
              <button
                type="button"
                onClick={() => {
                  const person = actionSheet.friendUser;
                  setActionSheet(null);
                  openChat(person);
                }}
                className="flex w-full touch-manipulation select-none items-center gap-3 border-b border-border/30 px-4 py-3.5 text-left transition-colors duration-150 active:bg-muted/70"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <MessageSquareText className="h-4 w-4" />
                </span>
                <span className="flex-1 text-[14px] font-semibold text-foreground">
                  Message
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground/60" />
              </button>

              <button
                type="button"
                onClick={() => {
                  handleFollowToggle(actionSheet.friendUser.id, sheetFollowing);
                  setActionSheet(null);
                }}
                className="flex w-full touch-manipulation select-none items-center gap-3 border-b border-border/30 px-4 py-3.5 text-left transition-colors duration-150 active:bg-muted/70"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  {sheetFollowing ? (
                    <UserCheck className="h-4 w-4" />
                  ) : (
                    <UserPlus className="h-4 w-4" />
                  )}
                </span>
                <span className="flex-1 text-[14px] font-semibold text-foreground">
                  {sheetFollowing ? 'Unfollow' : 'Follow'}
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground/60" />
              </button>

              <button
                type="button"
                onClick={() => {
                  const username = actionSheet.friendUser.username;
                  setActionSheet(null);
                  navigate(`/profile/${username}`);
                }}
                className="flex w-full touch-manipulation select-none items-center gap-3 px-4 py-3.5 text-left transition-colors duration-150 active:bg-muted/70"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <UserRound className="h-4 w-4" />
                </span>
                <span className="flex-1 text-[14px] font-semibold text-foreground">
                  View profile
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground/60" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setConfirmRemove({
                  friendId: actionSheet.friendId,
                  friendUser: actionSheet.friendUser,
                });
                setActionSheet(null);
              }}
              className="mt-2.5 flex w-full touch-manipulation select-none items-center gap-3 rounded-2xl bg-destructive/10 px-4 py-3.5 text-left ring-1 ring-inset ring-destructive/15 transition-colors duration-150 active:bg-destructive/15"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                <UserMinus className="h-4 w-4" />
              </span>
              <span className="flex-1 text-[14px] font-semibold text-destructive">
                Remove friend
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActionSheet(null)}
              className="mt-2.5 w-full touch-manipulation select-none rounded-2xl bg-muted/70 py-3.5 text-[14px] font-bold text-foreground transition-transform duration-150 active:scale-[0.98]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <ConfirmationDialog
        open={!!confirmRemove}
        onOpenChange={(open) => !open && setConfirmRemove(null)}
        title="Remove User"
        description={`Do you want to remove ${confirmRemove?.friendUser?.name || 'this user'} from your Chat list and Friends?`}
        confirmText="Sure"
        cancelText="Cancel"
        variant="destructive"
        onConfirm={() => {
          if (confirmRemove) {
            handleRemoveFriend(
              confirmRemove.friendId,
              confirmRemove.friendUser
            );
          }
        }}
      />
    </Layout>
  );
};

export default Friends;
