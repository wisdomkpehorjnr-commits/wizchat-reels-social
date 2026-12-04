import VerifiedBadge from '@/components/VerifiedBadge';
import { useMemo, useState, useEffect, useRef, type ElementType } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
  MessageSquareText,
  WifiOff,
  UserRoundPlus,
  RefreshCw,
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
/* Native glass visual language — semantic tokens only, so every       */
/* theme (including ultra) stays pure.                                 */
/* ------------------------------------------------------------------ */

const GLASS_CARD =
  'rounded-2xl bg-card/70 ring-1 ring-inset ring-border/40';

const FriendAvatar = ({
  person,
  size = 'normal',
}: {
  person: User;
  size?: 'small' | 'normal';
}) => (
  <Avatar
    className={`shrink-0 ring-1 ring-primary/15 ${
      size === 'normal' ? 'h-[52px] w-[52px]' : 'h-11 w-11'
    }`}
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
}: {
  icon: ElementType;
  title: string;
  description: string;
}) => (
  <div
    className={`wiz-rise flex min-h-[240px] w-full flex-col items-center justify-center rounded-3xl bg-card/70 px-6 py-10 text-center ring-1 ring-inset ring-border/40`}
  >
    <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
      <Icon className="h-7 w-7" strokeWidth={1.8} />
    </div>

    <h3 className="text-[17px] font-extrabold tracking-tight text-foreground">
      {title}
    </h3>

    <p className="mt-1.5 max-w-[17rem] text-[13.5px] leading-relaxed text-muted-foreground">
      {description}
    </p>
  </div>
);

const RowSkeleton = ({ delay }: { delay: number }) => (
  <div
    className={`wiz-rise flex items-center gap-3 p-3 ${GLASS_CARD}`}
    style={{ animationDelay: `${delay}ms` }}
  >
    <Skeleton className="h-[52px] w-[52px] shrink-0 rounded-full" />
    <div className="min-w-0 flex-1 space-y-2">
      <Skeleton className="h-3.5 w-2/5 rounded-full" />
      <Skeleton className="h-3 w-1/4 rounded-full" />
    </div>
    <div className="flex shrink-0 items-center gap-1.5">
      <Skeleton className="h-9 w-9 rounded-full" />
      <Skeleton className="h-9 w-9 rounded-full" />
    </div>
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
  const hasLoadedRef = useRef(false);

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

  // Condense the glass app bar on real vertical scroll (window or any
  // nested scroll container). Horizontal scrollers are ignored.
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

  const activeIndex = Math.max(0, TAB_ORDER.indexOf(activeTab));

  const totalConnections =
    acceptedFriends.length + pendingRequests.length + sentRequests.length;

  return (
    <Layout>
      <style>{`
        @keyframes wizRise {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .wiz-rise {
          animation: wizRise 0.34s cubic-bezier(0.22, 1, 0.36, 1) backwards;
        }
        @media (prefers-reduced-motion: reduce) {
          .wiz-rise { animation: none; }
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
          {/* ---------------- Frosted glass app bar ---------------- */}
          <div
            className={`sticky top-0 z-30 bg-background/70 backdrop-blur-2xl transition-[box-shadow,border-color] duration-300 ${
              condensed
                ? 'border-b border-border/60 shadow-[0_4px_20px_-12px_rgba(0,0,0,0.35)]'
                : 'border-b border-transparent'
            }`}
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
          >
            <div className="mx-auto w-full max-w-3xl px-4">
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
                      {totalConnections > 0
                        ? `${acceptedFriends.length} friends · ${pendingRequests.length} requests · ${sentRequests.length} sent`
                        : 'Your people, your connections.'}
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
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-muted-foreground" />

                <Input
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

              {/* iOS segmented control with sliding pill */}
              <TabsList className="relative my-2.5 grid h-11 w-full grid-cols-3 rounded-full bg-muted/60 p-1">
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
                    { key: 'friends', label: 'Friends', icon: Users, count: acceptedFriends.length },
                    { key: 'pending', label: 'Requests', icon: Clock, count: pendingRequests.length },
                    { key: 'sent', label: 'Sent', icon: UserPlus, count: sentRequests.length },
                  ] as const
                ).map((tab) => {
                  const active = activeTab === tab.key;
                  const TabIcon = tab.icon;

                  return (
                    <TabsTrigger
                      key={tab.key}
                      value={tab.key}
                      className="relative z-10 flex h-full touch-manipulation items-center justify-center gap-1 rounded-full text-[12px] font-bold text-muted-foreground transition-colors duration-200 data-[state=active]:bg-transparent data-[state=active]:text-primary-foreground data-[state=active]:shadow-none"
                    >
                      <TabIcon className="h-3.5 w-3.5 shrink-0" />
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
            </div>
          </div>

          <div className="mx-auto w-full max-w-3xl px-4 pt-3">
            {/* Offline notice — theme-pure muted glass */}
            {isOffline && (
              <div className="wiz-rise mb-4 flex items-start gap-2.5 rounded-2xl bg-muted/60 p-3.5 ring-1 ring-inset ring-border/40">
                <WifiOff className="mt-px h-4 w-4 shrink-0 text-muted-foreground" />
                <p className="text-[13px] font-medium leading-snug text-muted-foreground">
                  You're offline. Your saved friends are still available.
                </p>
              </div>
            )}

            {/* ---------------- Search results ---------------- */}
            {searchTerm.trim() && (
              <section className="mb-5 w-full">
                <div className="mb-2.5 flex select-none items-center gap-2 px-0.5">
                  <h2 className="text-[15px] font-extrabold tracking-tight text-foreground">
                    Search results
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
                  <div className="space-y-2">
                    {searchResults.map((searchUser, index) => (
                      <div
                        key={searchUser.id}
                        style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
                        className={`wiz-rise flex min-w-0 select-none items-center gap-3 p-3 ${GLASS_CARD}`}
                      >
                        <Link
                          to={`/profile/${searchUser.username}`}
                          className="shrink-0 transition-opacity duration-150 active:opacity-60"
                          aria-label={`View ${searchUser.name}'s profile`}
                        >
                          <FriendAvatar person={searchUser} size="small" />
                        </Link>

                        <div className="min-w-0 flex-1">
                          <Link
                            to={`/profile/${searchUser.username}`}
                            className="block transition-opacity duration-150 active:opacity-60"
                          >
                            <h3 className="flex items-center truncate text-[15px] font-bold text-foreground">
                              <span className="truncate">{searchUser.name}</span>
                              {(searchUser as any)?.is_verified && (
                                <VerifiedBadge size={14} className="ml-1 shrink-0" />
                              )}
                            </h3>
                            <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                              @{searchUser.username}
                            </p>
                          </Link>
                        </div>

                        <Button
                          onClick={() => sendFriendRequest(searchUser.id)}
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
                  <div className="wiz-rise rounded-2xl bg-muted/40 px-4 py-8 text-center ring-1 ring-inset ring-border/30">
                    <Search className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
                    <p className="text-sm font-bold text-foreground">
                      No people found
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Try another name or username.
                    </p>
                  </div>
                ) : null}
              </section>
            )}

            {/* ---------------- Friends ---------------- */}
            <TabsContent value="friends" className="mt-0 w-full space-y-3">
              <div className="flex select-none items-center gap-2 px-0.5">
                <h2 className="text-[15px] font-extrabold tracking-tight text-foreground">
                  Your friends
                </h2>

                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-muted-foreground">
                  {acceptedFriends.length}
                </span>
              </div>

              {loading && !isOffline ? (
                <div className="space-y-2">
                  {[...Array(6)].map((_, index) => (
                    <RowSkeleton key={index} delay={index * 60} />
                  ))}
                </div>
              ) : acceptedFriends.length > 0 ? (
                <div className="space-y-2">
                  {acceptedFriends.map((friend, index) => {
                    const friendUser = getFriendUser(friend);
                    const isFollowing = Boolean(followingStates[friendUser.id]);

                    return (
                      <article
                        key={friend.id}
                        style={{ animationDelay: `${Math.min(index, 10) * 35}ms` }}
                        className={`wiz-rise flex min-w-0 select-none items-center gap-3 p-3 ${GLASS_CARD}`}
                      >
                        <Link
                          to={`/profile/${friendUser.username}`}
                          className="shrink-0 transition-opacity duration-150 active:opacity-60"
                          aria-label={`View ${friendUser.name}'s profile`}
                        >
                          <FriendAvatar person={friendUser} />
                        </Link>

                        <div className="min-w-0 flex-1">
                          <Link
                            to={`/profile/${friendUser.username}`}
                            className="block transition-opacity duration-150 active:opacity-60"
                          >
                            <h3 className="flex items-center truncate text-[15px] font-bold leading-tight text-foreground">
                              <span className="truncate">{friendUser.name}</span>
                              {(friendUser as any)?.is_verified && (
                                <VerifiedBadge size={14} className="ml-1 shrink-0" />
                              )}
                            </h3>

                            <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                              @{friendUser.username}
                            </p>
                          </Link>
                        </div>

                        {/* Icon-first circular actions */}
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            type="button"
                            variant="secondary"
                            size="icon"
                            onClick={() =>
                              handleFollowToggle(friendUser.id, isFollowing)
                            }
                            aria-label={
                              isFollowing
                                ? `Unfollow ${friendUser.name}`
                                : `Follow ${friendUser.name}`
                            }
                            title={isFollowing ? 'Following' : 'Follow'}
                            className={`h-9 w-9 shrink-0 rounded-full p-0 shadow-none transition-transform duration-150 active:scale-90 sm:h-10 sm:w-10 ${
                              isFollowing
                                ? 'bg-primary/10 text-primary ring-1 ring-inset ring-primary/15 hover:bg-primary/15'
                                : 'bg-primary text-primary-foreground hover:bg-primary/90'
                            }`}
                          >
                            {isFollowing ? (
                              <UserCheck className="h-4 w-4" />
                            ) : (
                              <UserPlus className="h-4 w-4" />
                            )}
                          </Button>

                          <Button
                            type="button"
                            variant="secondary"
                            size="icon"
                            onClick={() => openChat(friendUser)}
                            disabled={openingChatId === friendUser.id}
                            aria-label={`Message ${friendUser.name}`}
                            title="Message"
                            className="h-9 w-9 shrink-0 rounded-full bg-primary/10 p-0 text-primary shadow-none ring-1 ring-inset ring-primary/15 transition-transform duration-150 hover:bg-primary/15 active:scale-90 sm:h-10 sm:w-10"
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
                            onClick={() =>
                              setConfirmRemove({
                                friendId: friend.id,
                                friendUser,
                              })
                            }
                            aria-label={`Remove ${friendUser.name}`}
                            title="Remove friend"
                            className="h-9 w-9 shrink-0 rounded-full bg-destructive/10 p-0 text-destructive shadow-none transition-transform duration-150 hover:bg-destructive/15 hover:text-destructive active:scale-90 sm:h-10 sm:w-10"
                          >
                            <UserMinus className="h-4 w-4" />
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  icon={isOffline ? WifiOff : Users}
                  title={isOffline ? 'Your friends will appear here' : 'No friends yet'}
                  description={
                    isOffline
                      ? "Your saved friends will be available here. They'll refresh when you're back online."
                      : 'Search for people above, send friend requests, and start building your circle.'
                  }
                />
              )}

              {!loading && acceptedFriends.length > 4 && (
                <div className="flex select-none items-center justify-center gap-2.5 py-6 text-muted-foreground/70">
                  <span className="h-px w-8 rounded-full bg-border" />
                  <Check className="h-3.5 w-3.5" />
                  <span className="text-[11px] font-semibold">
                    You're all caught up
                  </span>
                  <span className="h-px w-8 rounded-full bg-border" />
                </div>
              )}
            </TabsContent>

            {/* ---------------- Incoming requests ---------------- */}
            <TabsContent value="pending" className="mt-0 w-full space-y-3">
              <div className="flex select-none items-center gap-2 px-0.5">
                <h2 className="text-[15px] font-extrabold tracking-tight text-foreground">
                  Friend requests
                </h2>

                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-muted-foreground">
                  {pendingRequests.length}
                </span>
              </div>

              {pendingRequests.length > 0 ? (
                <div className="space-y-2">
                  {pendingRequests.map((request, index) => (
                    <article
                      key={request.id}
                      style={{ animationDelay: `${Math.min(index, 10) * 35}ms` }}
                      className={`wiz-rise flex min-w-0 select-none items-center gap-3 p-3 ${GLASS_CARD}`}
                    >
                      <Link
                        to={`/profile/${request.requester.username}`}
                        className="shrink-0 transition-opacity duration-150 active:opacity-60"
                        aria-label={`View ${request.requester.name}'s profile`}
                      >
                        <FriendAvatar person={request.requester} />
                      </Link>

                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/profile/${request.requester.username}`}
                          className="block transition-opacity duration-150 active:opacity-60"
                        >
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
                        </Link>

                        <Badge
                          variant="secondary"
                          className="mt-1.5 rounded-full border-0 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary"
                        >
                          <Clock className="mr-1 h-3 w-3" />
                          Waiting for you
                        </Badge>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          onClick={() => acceptFriendRequest(request.id)}
                          size="sm"
                          className="h-9 rounded-full px-4 text-xs font-bold shadow-sm shadow-primary/25 transition-transform duration-150 active:scale-95 sm:h-10"
                        >
                          <Check className="mr-1 h-3.5 w-3.5" />
                          Accept
                        </Button>

                        <Button
                          variant="outline"
                          size="icon"
                          disabled
                          aria-label="Decline request unavailable"
                          title="Decline unavailable"
                          className="h-9 w-9 shrink-0 rounded-full border-border/50 bg-muted/40 text-muted-foreground sm:h-10 sm:w-10"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </article>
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
              <div className="flex select-none items-center gap-2 px-0.5">
                <h2 className="text-[15px] font-extrabold tracking-tight text-foreground">
                  Sent requests
                </h2>

                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-muted-foreground">
                  {sentRequests.length}
                </span>
              </div>

              {sentRequests.length > 0 ? (
                <div className="space-y-2">
                  {sentRequests.map((request, index) => (
                    <article
                      key={request.id}
                      style={{ animationDelay: `${Math.min(index, 10) * 35}ms` }}
                      className={`wiz-rise flex min-w-0 select-none items-center gap-3 p-3 ${GLASS_CARD}`}
                    >
                      <Link
                        to={`/profile/${request.addressee.username}`}
                        className="shrink-0 transition-opacity duration-150 active:opacity-60"
                        aria-label={`View ${request.addressee.name}'s profile`}
                      >
                        <FriendAvatar person={request.addressee} />
                      </Link>

                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/profile/${request.addressee.username}`}
                          className="block transition-opacity duration-150 active:opacity-60"
                        >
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
                        </Link>
                      </div>

                      <Badge
                        variant="secondary"
                        className="shrink-0 rounded-full border-0 bg-muted px-2.5 py-1 text-[10px] font-bold text-muted-foreground"
                      >
                        <Clock className="mr-1 h-3 w-3" />
                        Pending
                      </Badge>
                    </article>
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
          </div>
        </Tabs>
      </main>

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
