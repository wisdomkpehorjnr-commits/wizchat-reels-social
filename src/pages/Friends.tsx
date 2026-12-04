
import VerifiedBadge from '@/components/VerifiedBadge';
import { useMemo, useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage as RawAvatarImage } from '@/components/ui/avatar';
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
  Sparkles,
  ArrowUpRight,
  UserRoundPlus,
  RefreshCw,
  UserRoundCheck,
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
    cacheStatus,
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

  const [friends, setFriends] = useState<Friend[]>(
    tabCachedFriends || cachedFriends || localStorageFriends || []
  );

  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [loading, setLoading] = useState(
    !(tabCachedFriends || cachedFriends || localStorageFriends)
  );
  const [error, setError] = useState<Error | null>(null);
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

  const hasLoadedRef = useRef(false);

  useEffect(() => {
    if (tabCachedFriends && tabCachedFriends.length > 0) {
      setFriends(tabCachedFriends);
      setLoading(false);
    }
  }, [tabCachedFriends]);

  useEffect(() => {
    if (cachedFriends && cachedFriends.length > 0) {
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

    loadFriends(false);
    hasLoadedRef.current = true;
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

          data.forEach(f => {
            states[f.following_id] = true;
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

  const loadFriends = async (silent = false) => {
    if (!user) return;

    try {
      if (!silent) {
        setLoading(true);
      }

      setError(null);

      const userFriends = await dataService.getFriends();

      setFriends(userFriends);
      saveFriendsToCache(userFriends);

      setCachedFriends(userFriends);
      cacheTabFriends(userFriends);
    } catch (error) {
      console.error('Error loading friends:', error);

      if (!silent && friendsStore.friends.length === 0 && navigator.onLine) {
        const err = error instanceof Error
          ? error
          : new Error('Failed to load friends');

        setError(err);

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

      const filteredUsers = users.filter(u =>
        u.id !== user?.id &&
        !friends.some(f =>
          f.requester.id === u.id ||
          f.addressee.id === u.id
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

      setSearchResults(prev =>
        prev.filter(u => u.id !== userId)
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

  const unfriendUser = async (friendId: string) => {
    try {
      await dataService.unfriend(friendId);

      toast({
        title: 'Success',
        description: 'User unfriended',
      });

      loadFriends();
    } catch (error) {
      console.error('Error unfriending user:', error);

      toast({
        title: 'Error',
        description: 'Failed to unfriend user',
        variant: 'destructive',
      });
    }
  };

  const handleFollowToggle = async (
    userId: string,
    currentlyFollowing: boolean
  ) => {
    try {
      if (typeof currentlyFollowing !== 'boolean') {
        currentlyFollowing = false;
      }

      const newState = !currentlyFollowing;

      setFollowingStates(prev => {
        const updated = {
          ...prev,
          [userId]: newState,
        };

        try {
          localStorage.setItem(
            'wizchat_follow_states',
            JSON.stringify(updated)
          );
        } catch {}

        return updated;
      });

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

      setFollowingStates(prev => {
        const reverted = {
          ...prev,
          [userId]: currentlyFollowing,
        };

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

        setFollowingStates(prev => {
          const updated = {
            ...prev,
            [friendUser.id]: false,
          };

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

      window.dispatchEvent(
        new CustomEvent('chatListUpdate')
      );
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
    f => f.status === 'accepted'
  );

  const pendingRequests = friends.filter(
    f => f.status === 'pending' && f.addressee.id === user?.id
  );

  const sentRequests = friends.filter(
    f => f.status === 'pending' && f.requester.id === user?.id
  );

  const getFriendUser = (friend: Friend) =>
    friend.requester.id === user?.id
      ? friend.addressee
      : friend.requester;

  const FriendAvatar = ({
    person,
    size = 'large',
  }: {
    person: User;
    size?: 'small' | 'large';
  }) => (
    <Avatar
      className={`shrink-0 ring-2 ring-primary/10 ${
        size === 'large' ? 'h-14 w-14 sm:h-16 sm:w-16' : 'h-12 w-12'
      }`}
    >
      <AvatarImage src={person.avatar} />
      <AvatarFallback className="bg-primary/10 font-bold text-primary">
        {person.name?.charAt(0)?.toUpperCase() || '?'}
      </AvatarFallback>
    </Avatar>
  );

  const EmptyState = ({
    icon: Icon,
    title,
    description,
  }: {
    icon: React.ElementType;
    title: string;
    description: string;
  }) => (
    <div className="flex min-h-[280px] w-full flex-col items-center justify-center rounded-[1.75rem] border border-border/60 bg-card px-5 py-10 text-center shadow-sm sm:min-h-[320px]">
      <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-[1.7rem] bg-primary/10 text-primary">
        <Icon className="h-9 w-9" strokeWidth={1.8} />
      </div>

      <h3 className="text-lg font-extrabold tracking-tight text-foreground sm:text-xl">
        {title}
      </h3>

      <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
    </div>
  );

  return (
    <Layout>
      <main className="min-h-[calc(100dvh-4rem)] w-full overflow-x-hidden bg-background pb-8">
        <div className="w-full px-3 pb-6 pt-4 sm:px-5 sm:pt-6 md:px-8 lg:px-10">

          {/* Premium Friends header */}
          <section className="relative mb-5 w-full overflow-hidden rounded-[1.75rem] border border-border/60 bg-card shadow-sm">
            <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-primary/10 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 left-1/3 h-48 w-48 rounded-full bg-primary/5 blur-3xl" />

            <div className="relative flex flex-col gap-5 p-4 sm:p-6 md:flex-row md:items-center md:justify-between md:p-7">
              <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[1.25rem] bg-primary text-primary-foreground shadow-lg shadow-primary/15 sm:h-16 sm:w-16">
                  <Users className="h-7 w-7 sm:h-8 sm:w-8" strokeWidth={2} />
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-3xl">
                      Friends
                    </h1>

                    <Sparkles className="h-5 w-5 text-primary" />
                  </div>

                  <p className="mt-1 text-sm text-muted-foreground sm:text-base">
                    Your people, your connections.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 md:w-auto md:min-w-[300px]">
                <div className="rounded-2xl border border-border/50 bg-background/70 px-3 py-3 text-center backdrop-blur-xl">
                  <p className="text-xl font-black tabular-nums text-foreground sm:text-2xl">
                    {acceptedFriends.length}
                  </p>
                  <p className="mt-0.5 text-[10px] font-semibold text-muted-foreground sm:text-xs">
                    Friends
                  </p>
                </div>

                <div className="rounded-2xl border border-border/50 bg-background/70 px-3 py-3 text-center backdrop-blur-xl">
                  <p className="text-xl font-black tabular-nums text-foreground sm:text-2xl">
                    {pendingRequests.length}
                  </p>
                  <p className="mt-0.5 text-[10px] font-semibold text-muted-foreground sm:text-xs">
                    Requests
                  </p>
                </div>

                <div className="rounded-2xl border border-border/50 bg-background/70 px-3 py-3 text-center backdrop-blur-xl">
                  <p className="text-xl font-black tabular-nums text-foreground sm:text-2xl">
                    {sentRequests.length}
                  </p>
                  <p className="mt-0.5 text-[10px] font-semibold text-muted-foreground sm:text-xs">
                    Sent
                  </p>
                </div>
              </div>
            </div>

            {/* Search */}
            <div className="relative border-t border-border/50 bg-background/40 p-3 sm:p-4 md:px-6">
              <div className="relative">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />

                <Input
                  placeholder="Find people by name or username..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-12 w-full rounded-2xl border-border/60 bg-background pl-12 pr-11 text-sm shadow-sm transition-all placeholder:text-muted-foreground/80 focus-visible:ring-2 focus-visible:ring-primary/30 sm:h-14 sm:text-base"
                />

                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setSearchResults([]);
                    }}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {isOffline && (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-muted/70 px-3 py-2 text-xs font-medium text-muted-foreground">
                  <WifiOff className="h-4 w-4 shrink-0" />
                  You're offline. Your saved friends are still available.
                </div>
              )}
            </div>
          </section>

          {/* Search results */}
          {searchTerm.trim() && (
            <section className="mb-5 w-full rounded-[1.5rem] border border-border/60 bg-card p-3 shadow-sm sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-foreground sm:text-lg">
                    Search results
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                    People you can connect with
                  </p>
                </div>

                {searchLoading && (
                  <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-primary" />
                )}
              </div>

              {searchLoading && searchResults.length === 0 ? (
                <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {[1, 2, 3].map(index => (
                    <div
                      key={index}
                      className="flex items-center gap-3 rounded-2xl border border-border/50 p-3"
                    >
                      <Skeleton className="h-12 w-12 rounded-full" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-3.5 w-28" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : searchResults.length > 0 ? (
                <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {searchResults.map(searchUser => (
                    <div
                      key={searchUser.id}
                      className="flex min-w-0 items-center gap-3 rounded-2xl border border-border/60 bg-background/70 p-3 transition-colors hover:bg-muted/40"
                    >
                      <Link
                        to={`/profile/${searchUser.username}`}
                        className="shrink-0"
                      >
                        <Avatar className="h-12 w-12 ring-2 ring-primary/10">
                          <AvatarImage src={searchUser.avatar} />
                          <AvatarFallback className="bg-primary/10 font-bold text-primary">
                            {searchUser.name.charAt(0)}
                          </AvatarFallback>
                        </Avatar>
                      </Link>

                      <div className="min-w-0 flex-1">
                        <Link to={`/profile/${searchUser.username}`}>
                          <h3 className="flex items-center truncate text-sm font-bold text-foreground hover:text-primary">
                            <span className="truncate">{searchUser.name}</span>
                            {(searchUser as any)?.is_verified && (
                              <VerifiedBadge size={15} className="ml-1 shrink-0" />
                            )}
                          </h3>
                        </Link>

                        <p className="truncate text-xs text-muted-foreground">
                          @{searchUser.username}
                        </p>
                      </div>

                      <Button
                        onClick={() => sendFriendRequest(searchUser.id)}
                        size="sm"
                        className="h-9 shrink-0 rounded-full px-3 text-xs font-bold shadow-sm"
                      >
                        <UserPlus className="mr-1.5 h-3.5 w-3.5" />
                        Add
                      </Button>
                    </div>
                  ))}
                </div>
              ) : !searchLoading ? (
                <div className="flex flex-col items-center justify-center rounded-2xl bg-muted/40 px-4 py-8 text-center">
                  <Search className="mb-3 h-8 w-8 text-muted-foreground" />
                  <p className="font-semibold text-foreground">
                    No people found
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Try another name or username.
                  </p>
                </div>
              ) : null}
            </section>
          )}

          {/* Main friends tabs */}
          <Tabs defaultValue="friends" className="w-full">

            <div className="mb-5 w-full rounded-2xl border border-border/60 bg-muted/40 p-1.5 shadow-sm">
              <TabsList className="grid h-auto w-full grid-cols-3 gap-1 bg-transparent p-0">
                <TabsTrigger
                  value="friends"
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:gap-2 sm:text-sm"
                >
                  <Users className="h-4 w-4 shrink-0" />
                  <span>Friends</span>
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] tabular-nums data-[state=active]:bg-primary/10 sm:text-xs">
                    {acceptedFriends.length}
                  </span>
                </TabsTrigger>

                <TabsTrigger
                  value="pending"
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:gap-2 sm:text-sm"
                >
                  <Clock className="h-4 w-4 shrink-0" />
                  <span>Requests</span>
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] tabular-nums sm:text-xs">
                    {pendingRequests.length}
                  </span>
                </TabsTrigger>

                <TabsTrigger
                  value="sent"
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:gap-2 sm:text-sm"
                >
                  <UserPlus className="h-4 w-4 shrink-0" />
                  <span>Sent</span>
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] tabular-nums sm:text-xs">
                    {sentRequests.length}
                  </span>
                </TabsTrigger>
              </TabsList>
            </div>

            {/* Friends */}
            <TabsContent value="friends" className="mt-0 w-full space-y-3">
              <div className="flex items-center justify-between gap-3 px-1">
                <div>
                  <h2 className="text-lg font-extrabold tracking-tight text-foreground sm:text-xl">
                    Your friends
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                    Stay connected with your people.
                  </p>
                </div>

                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => loadFriends()}
                  disabled={loading}
                  aria-label="Refresh friends"
                  className="h-10 w-10 shrink-0 rounded-full bg-muted/60 hover:bg-muted"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                </Button>
              </div>

              {loading && !isOffline ? (
                <div className="grid w-full grid-cols-1 gap-3 xl:grid-cols-2">
                  {[...Array(6)].map((_, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-3 rounded-[1.4rem] border border-border/60 bg-card p-3.5 shadow-sm sm:p-4"
                    >
                      <Skeleton className="h-14 w-14 shrink-0 rounded-full sm:h-16 sm:w-16" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <Skeleton className="h-4 w-32" />
                        <Skeleton className="h-3 w-24" />
                      </div>
                      <Skeleton className="h-9 w-9 rounded-xl" />
                    </div>
                  ))}
                </div>
              ) : acceptedFriends.length > 0 ? (
                <div className="grid w-full grid-cols-1 gap-3 xl:grid-cols-2">
                  {acceptedFriends.map(friend => {
                    const friendUser = getFriendUser(friend);
                    const isFollowing = Boolean(followingStates[friendUser.id]);

                    return (
                      <article
                        key={friend.id}
                        className="group flex min-w-0 items-center gap-3 rounded-[1.4rem] border border-border/60 bg-card p-3 shadow-sm transition-all duration-200 hover:border-primary/25 hover:shadow-md sm:gap-4 sm:p-4"
                      >
                        <Link
                          to={`/profile/${friendUser.username}`}
                          className="shrink-0"
                          aria-label={`View ${friendUser.name}'s profile`}
                        >
                          <FriendAvatar person={friendUser} />
                        </Link>

                        <div className="min-w-0 flex-1">
                          <Link
                            to={`/profile/${friendUser.username}`}
                            className="block"
                          >
                            <h3 className="flex items-center truncate text-sm font-extrabold text-foreground transition-colors group-hover:text-primary sm:text-base">
                              <span className="truncate">{friendUser.name}</span>
                              {(friendUser as any)?.is_verified && (
                                <VerifiedBadge
                                  size={16}
                                  className="ml-1 shrink-0"
                                />
                              )}
                            </h3>
                          </Link>

                          <p className="mt-0.5 truncate text-xs font-medium text-muted-foreground sm:text-sm">
                            @{friendUser.username}
                          </p>

                          <div className="mt-2 flex items-center gap-1.5">
                            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                            <span className="text-[10px] font-semibold text-muted-foreground sm:text-xs">
                              WizChat friend
                            </span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                          <Button
                            variant={isFollowing ? 'secondary' : 'default'}
                            size="sm"
                            onClick={() =>
                              handleFollowToggle(friendUser.id, isFollowing)
                            }
                            className={`h-9 rounded-full px-2.5 text-[11px] font-bold shadow-none sm:px-3 sm:text-xs ${
                              isFollowing
                                ? 'bg-primary/10 text-primary hover:bg-primary/20'
                                : 'bg-primary text-primary-foreground hover:bg-primary/90'
                            }`}
                          >
                            {isFollowing ? (
                              <UserCheck className="mr-1 h-3.5 w-3.5" />
                            ) : (
                              <UserPlus className="mr-1 h-3.5 w-3.5" />
                            )}
                            <span className="hidden xs:inline">
                              {isFollowing ? 'Following' : 'Follow'}
                            </span>
                            <span className="xs:hidden">
                              {isFollowing ? 'Following' : 'Follow'}
                            </span>
                          </Button>

                          <Button
                            variant="outline"
                            size="icon"
                            onClick={() => openChat(friendUser)}
                            disabled={openingChatId === friendUser.id}
                            aria-label={`Message ${friendUser.name}`}
                            title="Message"
                            className="h-9 w-9 shrink-0 rounded-xl border-primary/20 bg-primary/10 text-primary shadow-none hover:bg-primary/20"
                          >
                            {openingChatId === friendUser.id ? (
                              <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
                            ) : (
                              <MessageSquareText className="h-4 w-4" />
                            )}
                          </Button>

                          <Button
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
                            className="h-9 w-9 shrink-0 rounded-xl bg-destructive/10 text-destructive hover:bg-destructive hover:text-destructive-foreground"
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
            </TabsContent>

            {/* Incoming friend requests */}
            <TabsContent value="pending" className="mt-0 w-full space-y-3">
              <div className="px-1">
                <h2 className="text-lg font-extrabold tracking-tight text-foreground sm:text-xl">
                  Friend requests
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                  People who want to connect with you.
                </p>
              </div>

              {pendingRequests.length > 0 ? (
                <div className="grid w-full grid-cols-1 gap-3 xl:grid-cols-2">
                  {pendingRequests.map(request => (
                    <article
                      key={request.id}
                      className="flex min-w-0 items-center gap-3 rounded-[1.4rem] border border-border/60 bg-card p-3.5 shadow-sm sm:gap-4 sm:p-4"
                    >
                      <Link
                        to={`/profile/${request.requester.username}`}
                        className="shrink-0"
                      >
                        <FriendAvatar person={request.requester} />
                      </Link>

                      <div className="min-w-0 flex-1">
                        <Link to={`/profile/${request.requester.username}`}>
                          <h3 className="flex items-center truncate text-sm font-extrabold text-foreground hover:text-primary sm:text-base">
                            <span className="truncate">
                              {request.requester.name}
                            </span>
                            {(request.requester as any)?.is_verified && (
                              <VerifiedBadge size={16} className="ml-1 shrink-0" />
                            )}
                          </h3>
                        </Link>

                        <p className="mt-0.5 truncate text-xs text-muted-foreground sm:text-sm">
                          @{request.requester.username}
                        </p>

                        <Badge
                          variant="secondary"
                          className="mt-2 rounded-full border-0 bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary"
                        >
                          <Clock className="mr-1 h-3 w-3" />
                          Waiting for you
                        </Badge>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          onClick={() => acceptFriendRequest(request.id)}
                          size="sm"
                          className="h-9 rounded-full px-3 text-xs font-bold"
                        >
                          <Check className="mr-1 h-3.5 w-3.5" />
                          Accept
                        </Button>

                        <Button
                          variant="outline"
                          size="icon"
                          disabled
                          aria-label="Decline request unavailable"
                          className="h-9 w-9 rounded-xl border-border/60 text-muted-foreground"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={UserRoundCheck}
                  title="No pending requests"
                  description="You're all caught up. New friend requests will show up here."
                />
              )}
            </TabsContent>

            {/* Sent friend requests */}
            <TabsContent value="sent" className="mt-0 w-full space-y-3">
              <div className="px-1">
                <h2 className="text-lg font-extrabold tracking-tight text-foreground sm:text-xl">
                  Sent requests
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                  Requests you've sent to other people.
                </p>
              </div>

              {sentRequests.length > 0 ? (
                <div className="grid w-full grid-cols-1 gap-3 xl:grid-cols-2">
                  {sentRequests.map(request => (
                    <article
                      key={request.id}
                      className="flex min-w-0 items-center gap-3 rounded-[1.4rem] border border-border/60 bg-card p-3.5 shadow-sm sm:gap-4 sm:p-4"
                    >
                      <Link
                        to={`/profile/${request.addressee.username}`}
                        className="shrink-0"
                      >
                        <FriendAvatar person={request.addressee} />
                      </Link>

                      <div className="min-w-0 flex-1">
                        <Link to={`/profile/${request.addressee.username}`}>
                          <h3 className="flex items-center truncate text-sm font-extrabold text-foreground hover:text-primary sm:text-base">
                            <span className="truncate">
                              {request.addressee.name}
                            </span>
                            {(request.addressee as any)?.is_verified && (
                              <VerifiedBadge size={16} className="ml-1 shrink-0" />
                            )}
                          </h3>
                        </Link>

                        <p className="mt-0.5 truncate text-xs text-muted-foreground sm:text-sm">
                          @{request.addressee.username}
                        </p>

                        <div className="mt-2 flex items-center gap-1.5 text-[10px] font-semibold text-muted-foreground sm:text-xs">
                          <Clock className="h-3.5 w-3.5" />
                          Awaiting response
                        </div>
                      </div>

                      <Badge
                        variant="secondary"
                        className="shrink-0 rounded-full border-0 bg-muted px-3 py-1.5 text-xs font-bold text-muted-foreground"
                      >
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
          </Tabs>
        </div>
      </main>

      {/* Existing remove-friend confirmation */}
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
