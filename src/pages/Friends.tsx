
import VerifiedBadge from '@/components/VerifiedBadge';
import { useMemo, useState, useEffect, useRef } from 'react';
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
  Sparkles,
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

  const FriendAvatar = ({
    person,
    size = 'normal',
  }: {
    person: User;
    size?: 'small' | 'normal';
  }) => (
    <Avatar
      className={`shrink-0 ring-2 ring-primary/10 ${
        size === 'normal' ? 'h-12 w-12 sm:h-13 sm:w-13' : 'h-10 w-10'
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
    icon: React.ElementType;
    title: string;
    description: string;
  }) => (
    <div className="flex min-h-[220px] w-full flex-col items-center justify-center rounded-2xl border border-border/60 bg-card px-5 py-8 text-center">
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Icon className="h-7 w-7" strokeWidth={1.8} />
      </div>

      <h3 className="text-base font-bold tracking-tight text-foreground sm:text-lg">
        {title}
      </h3>

      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
    </div>
  );

  return (
    <Layout>
      <main className="min-h-[calc(100dvh-4rem)] w-full overflow-x-hidden bg-background pb-6">
        <div className="mx-auto w-full px-3 pb-5 pt-3 sm:px-5 sm:pt-4 lg:px-7">

          {/* Compact page header */}
          <section className="relative mb-4 w-full overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
            <div className="pointer-events-none absolute -right-12 -top-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />

            <div className="relative flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm sm:h-12 sm:w-12">
                  <Users className="h-5 w-5 sm:h-6 sm:w-6" />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h1 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                      Friends
                    </h1>
                    <Sparkles className="h-4 w-4 text-primary" />
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                    Your people, your connections.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:w-[270px]">
                {[
                  { label: 'Friends', value: acceptedFriends.length },
                  { label: 'Requests', value: pendingRequests.length },
                  { label: 'Sent', value: sentRequests.length },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-border/50 bg-background/70 px-2 py-2 text-center"
                  >
                    <p className="text-lg font-extrabold tabular-nums text-foreground sm:text-xl">
                      {item.value}
                    </p>
                    <p className="text-[10px] font-semibold text-muted-foreground sm:text-xs">
                      {item.label}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Compact search */}
            <div className="border-t border-border/50 bg-background/40 px-3 py-2.5 sm:px-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

                <Input
                  placeholder="Search people by name or username..."
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  className="h-10 rounded-xl border-border/60 bg-background pl-10 pr-10 text-sm shadow-none focus-visible:ring-2 focus-visible:ring-primary/25"
                />

                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setSearchResults([]);
                    }}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {isOffline && (
                <div className="mt-2 flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs font-medium text-muted-foreground">
                  <WifiOff className="h-3.5 w-3.5 shrink-0" />
                  You're offline. Your saved friends are still available.
                </div>
              )}
            </div>
          </section>

          {/* Search results */}
          {searchTerm.trim() && (
            <section className="mb-4 w-full rounded-2xl border border-border/60 bg-card p-3 shadow-sm sm:p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-foreground sm:text-base">
                    Search results
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    People you can connect with
                  </p>
                </div>

                {searchLoading && (
                  <RefreshCw className="h-4 w-4 animate-spin text-primary" />
                )}
              </div>

              {searchLoading && searchResults.length === 0 ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {[1, 2, 3].map((index) => (
                    <div
                      key={index}
                      className="flex items-center gap-3 rounded-xl border border-border/50 p-3"
                    >
                      <Skeleton className="h-10 w-10 rounded-full" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-3.5 w-28" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : searchResults.length > 0 ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {searchResults.map((searchUser) => (
                    <div
                      key={searchUser.id}
                      className="flex min-w-0 items-center gap-2.5 rounded-xl border border-border/60 bg-background/60 p-2.5 transition-colors hover:bg-muted/40"
                    >
                      <Link
                        to={`/profile/${searchUser.username}`}
                        className="shrink-0"
                      >
                        <Avatar className="h-10 w-10 ring-1 ring-primary/10">
                          <AvatarImage src={searchUser.avatar} />
                          <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">
                            {searchUser.name.charAt(0)}
                          </AvatarFallback>
                        </Avatar>
                      </Link>

                      <div className="min-w-0 flex-1">
                        <Link to={`/profile/${searchUser.username}`}>
                          <h3 className="flex items-center truncate text-sm font-bold text-foreground hover:text-primary">
                            <span className="truncate">{searchUser.name}</span>
                            {(searchUser as any)?.is_verified && (
                              <VerifiedBadge size={14} className="ml-1 shrink-0" />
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
                        className="h-8 shrink-0 rounded-full px-3 text-xs font-bold"
                      >
                        <UserPlus className="mr-1 h-3.5 w-3.5" />
                        Add
                      </Button>
                    </div>
                  ))}
                </div>
              ) : !searchLoading ? (
                <div className="rounded-xl bg-muted/40 px-4 py-6 text-center">
                  <Search className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
                  <p className="text-sm font-semibold text-foreground">
                    No people found
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Try another name or username.
                  </p>
                </div>
              ) : null}
            </section>
          )}

          {/* Main tabs */}
          <Tabs defaultValue="friends" className="w-full">
            <div className="mb-4 w-full rounded-xl border border-border/60 bg-muted/40 p-1">
              <TabsList className="grid h-auto w-full grid-cols-3 gap-1 bg-transparent p-0">
                <TabsTrigger
                  value="friends"
                  className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:text-sm"
                >
                  <Users className="h-4 w-4" />
                  Friends
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] tabular-nums">
                    {acceptedFriends.length}
                  </span>
                </TabsTrigger>

                <TabsTrigger
                  value="pending"
                  className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:text-sm"
                >
                  <Clock className="h-4 w-4" />
                  Requests
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] tabular-nums">
                    {pendingRequests.length}
                  </span>
                </TabsTrigger>

                <TabsTrigger
                  value="sent"
                  className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold text-muted-foreground transition-all data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm sm:text-sm"
                >
                  <UserPlus className="h-4 w-4" />
                  Sent
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] tabular-nums">
                    {sentRequests.length}
                  </span>
                </TabsTrigger>
              </TabsList>
            </div>

            {/* Friends */}
            <TabsContent value="friends" className="mt-0 w-full space-y-3">
              <div className="flex items-center justify-between gap-3 px-1">
                <div>
                  <h2 className="text-base font-extrabold tracking-tight text-foreground sm:text-lg">
                    Your friends
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Stay connected with your people.
                  </p>
                </div>

                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => loadFriends()}
                  disabled={loading}
                  aria-label="Refresh friends"
                  className="h-9 w-9 shrink-0 rounded-xl border border-border/60 bg-card text-muted-foreground hover:bg-muted hover:text-primary"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                  />
                </Button>
              </div>

              {loading && !isOffline ? (
                <div className="grid w-full grid-cols-1 gap-2.5 xl:grid-cols-2">
                  {[...Array(6)].map((_, index) => (
                    <div
                      key={index}
                      className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-3"
                    >
                      <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <Skeleton className="h-3.5 w-32" />
                        <Skeleton className="h-3 w-24" />
                      </div>
                      <Skeleton className="h-8 w-8 rounded-xl" />
                    </div>
                  ))}
                </div>
              ) : acceptedFriends.length > 0 ? (
                <div className="grid w-full grid-cols-1 gap-2.5 xl:grid-cols-2">
                  {acceptedFriends.map((friend) => {
                    const friendUser = getFriendUser(friend);
                    const isFollowing = Boolean(followingStates[friendUser.id]);

                    return (
                      <article
                        key={friend.id}
                        className="group flex min-w-0 items-center gap-3 rounded-2xl border border-border/60 bg-card p-3 transition-all duration-200 hover:border-primary/25 hover:shadow-sm sm:gap-3.5"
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
                            <h3 className="flex items-center truncate text-sm font-bold text-foreground transition-colors group-hover:text-primary">
                              <span className="truncate">{friendUser.name}</span>
                              {(friendUser as any)?.is_verified && (
                                <VerifiedBadge
                                  size={14}
                                  className="ml-1 shrink-0"
                                />
                              )}
                            </h3>
                          </Link>

                          <p className="mt-0.5 truncate text-xs text-muted-foreground">
                            @{friendUser.username}
                          </p>

                          <div className="mt-1.5 flex items-center gap-1.5">
                            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                            <span className="text-[10px] font-medium text-muted-foreground">
                              WizChat friend
                            </span>
                          </div>
                        </div>

                        {/* Compact native-style actions */}
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              handleFollowToggle(friendUser.id, isFollowing)
                            }
                            aria-label={
                              isFollowing
                                ? `Unfollow ${friendUser.name}`
                                : `Follow ${friendUser.name}`
                            }
                            className={`h-8 rounded-full px-2.5 text-[11px] font-bold shadow-none transition-all sm:h-9 sm:px-3 sm:text-xs ${
                              isFollowing
                                ? 'border border-primary/15 bg-primary/10 text-primary hover:bg-primary/15'
                                : 'bg-primary text-primary-foreground hover:bg-primary/90'
                            }`}
                          >
                            {isFollowing ? (
                              <>
                                <UserCheck className="mr-1 h-3.5 w-3.5" />
                                Following
                              </>
                            ) : (
                              <>
                                <UserPlus className="mr-1 h-3.5 w-3.5" />
                                Follow
                              </>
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
                            className="h-8 w-8 shrink-0 rounded-xl border border-primary/15 bg-primary/10 text-primary shadow-none hover:bg-primary/15 sm:h-9 sm:w-9"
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
                            className="h-8 w-8 shrink-0 rounded-xl border border-destructive/10 bg-destructive/5 text-destructive shadow-none hover:bg-destructive hover:text-destructive-foreground sm:h-9 sm:w-9"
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
                <h2 className="text-base font-extrabold tracking-tight text-foreground sm:text-lg">
                  Friend requests
                </h2>
                <p className="text-xs text-muted-foreground">
                  People who want to connect with you.
                </p>
              </div>

              {pendingRequests.length > 0 ? (
                <div className="grid w-full grid-cols-1 gap-2.5 xl:grid-cols-2">
                  {pendingRequests.map((request) => (
                    <article
                      key={request.id}
                      className="flex min-w-0 items-center gap-3 rounded-2xl border border-border/60 bg-card p-3"
                    >
                      <Link
                        to={`/profile/${request.requester.username}`}
                        className="shrink-0"
                      >
                        <FriendAvatar person={request.requester} />
                      </Link>

                      <div className="min-w-0 flex-1">
                        <Link to={`/profile/${request.requester.username}`}>
                          <h3 className="flex items-center truncate text-sm font-bold text-foreground hover:text-primary">
                            <span className="truncate">
                              {request.requester.name}
                            </span>
                            {(request.requester as any)?.is_verified && (
                              <VerifiedBadge size={14} className="ml-1 shrink-0" />
                            )}
                          </h3>
                        </Link>

                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          @{request.requester.username}
                        </p>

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
                          className="h-8 rounded-full px-3 text-xs font-bold sm:h-9"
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
                          className="h-8 w-8 rounded-xl border-border/60 text-muted-foreground sm:h-9 sm:w-9"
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

            {/* Sent friend requests */}
            <TabsContent value="sent" className="mt-0 w-full space-y-3">
              <div className="px-1">
                <h2 className="text-base font-extrabold tracking-tight text-foreground sm:text-lg">
                  Sent requests
                </h2>
                <p className="text-xs text-muted-foreground">
                  Requests you've sent to other people.
                </p>
              </div>

              {sentRequests.length > 0 ? (
                <div className="grid w-full grid-cols-1 gap-2.5 xl:grid-cols-2">
                  {sentRequests.map((request) => (
                    <article
                      key={request.id}
                      className="flex min-w-0 items-center gap-3 rounded-2xl border border-border/60 bg-card p-3"
                    >
                      <Link
                        to={`/profile/${request.addressee.username}`}
                        className="shrink-0"
                      >
                        <FriendAvatar person={request.addressee} />
                      </Link>

                      <div className="min-w-0 flex-1">
                        <Link to={`/profile/${request.addressee.username}`}>
                          <h3 className="flex items-center truncate text-sm font-bold text-foreground hover:text-primary">
                            <span className="truncate">
                              {request.addressee.name}
                            </span>
                            {(request.addressee as any)?.is_verified && (
                              <VerifiedBadge size={14} className="ml-1 shrink-0" />
                            )}
                          </h3>
                        </Link>

                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          @{request.addressee.username}
                        </p>

                        <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          Awaiting response
                        </div>
                      </div>

                      <Badge
                        variant="secondary"
                        className="shrink-0 rounded-full border-0 bg-muted px-2.5 py-1 text-[10px] font-bold text-muted-foreground"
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
