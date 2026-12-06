import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  Users,
  UserPlus,
  UserCheck,
  Clock,
  MessageCircle,
  MoreHorizontal,
  RefreshCw,
  X,
  Check,
  UserMinus,
  WifiOff,
  ArrowUpDown,
  LayoutGrid,
  List,
  ChevronRight,
} from 'lucide-react';

import Layout from '@/components/Layout';
import VerifiedBadge from '@/components/VerifiedBadge';
import ConfirmationDialog from '@/components/ui/confirmation-dialog';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';

import { Friend, User } from '@/types';
import { dataService } from '@/services/dataService';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useCache } from '@/hooks/useCache';
import { supabase } from '@/integrations/supabase/client';

type FriendsTab = 'friends' | 'requests' | 'sent';
type ViewMode = 'list' | 'grid';
type SortMode = 'recent' | 'name';

const CACHE_KEY = 'wizchat-friends-page-cache';

const SURFACE =
  'border border-border/50 bg-card/75 shadow-sm shadow-muted-foreground/[0.06]';

const getInitials = (name?: string) => {
  if (!name) return '?';

  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase();
};

const PersonAvatar = ({
  person,
  size = 'md',
}: {
  person: User;
  size?: 'sm' | 'md' | 'lg';
}) => {
  const sizeClass =
    size === 'lg'
      ? 'h-[62px] w-[62px]'
      : size === 'sm'
        ? 'h-10 w-10'
        : 'h-[50px] w-[50px]';

  return (
    <Avatar className={`${sizeClass} shrink-0 border border-border/50`}>
      <AvatarImage src={person.avatar || person.photoURL || ''} />
      <AvatarFallback className="bg-primary/10 font-bold text-primary">
        {getInitials(person.name)}
      </AvatarFallback>
    </Avatar>
  );
};

const PersonName = ({
  person,
  large = false,
}: {
  person: User;
  large?: boolean;
}) => (
  <span
    className={`inline-flex min-w-0 items-center gap-1 font-bold text-foreground ${
      large ? 'text-[16px]' : 'text-[14px]'
    }`}
  >
    <span className="truncate">{person.name || 'WizChat user'}</span>
    {person.is_verified && (
      <VerifiedBadge size={14} className="shrink-0" />
    )}
  </span>
);

const EmptyState = ({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  action?: React.ReactNode;
}) => (
  <div
    className={`flex min-h-[300px] flex-col items-center justify-center rounded-[26px] px-6 py-12 text-center ${SURFACE}`}
  >
    <div className="mb-4 flex h-[68px] w-[68px] items-center justify-center rounded-full border border-primary/15 bg-primary/10">
      <Icon className="h-7 w-7 text-primary" strokeWidth={1.8} />
    </div>

    <h3 className="text-[17px] font-extrabold tracking-tight text-foreground">
      {title}
    </h3>

    <p className="mt-2 max-w-[280px] text-[13px] leading-relaxed text-muted-foreground">
      {description}
    </p>

    {action && <div className="mt-5">{action}</div>}
  </div>
);

const LoadingState = () => (
  <div className={`overflow-hidden rounded-[24px] ${SURFACE}`}>
    {Array.from({ length: 5 }).map((_, index) => (
      <div
        key={index}
        className="flex items-center gap-3 border-b border-border/30 px-4 py-4 last:border-0"
      >
        <Skeleton className="h-[50px] w-[50px] shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-4 w-2/5 rounded-full" />
          <Skeleton className="h-3 w-1/4 rounded-full" />
        </div>
        <Skeleton className="h-10 w-10 rounded-full" />
      </div>
    ))}
  </div>
);

const Friends = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const {
    cachedData,
    setCache,
  } = useCache<Friend[]>({
    key: CACHE_KEY,
    ttl: 24 * 60 * 60 * 1000,
  });

  const [friends, setFriends] = useState<Friend[]>(cachedData || []);
  const [loading, setLoading] = useState(!cachedData);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<FriendsTab>('friends');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const [confirmRemove, setConfirmRemove] = useState<{
    friendshipId: string;
    person: User;
  } | null>(null);

  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [openingChatId, setOpeningChatId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const openingChatRef = useRef(false);
  const loadedRef = useRef(false);

  // Keep the visible list in sync with the cache when the hook loads it.
  useEffect(() => {
    if (cachedData && !loadedRef.current) {
      setFriends(cachedData);
      setLoading(false);
    }
  }, [cachedData]);

  const loadFriends = useCallback(
    async (showRefresh = false) => {
      if (!user) {
        setFriends([]);
        setLoading(false);
        return;
      }

      if (showRefresh) {
        setRefreshing(true);
      } else if (friends.length === 0) {
        setLoading(true);
      }

      try {
        // getFriends() obtains the signed-in user internally.
        const result = await dataService.getFriends();
        const safeResult = Array.isArray(result) ? result : [];

        setFriends(safeResult);
        setCache(safeResult);
        loadedRef.current = true;
      } catch (error) {
        console.error('Error loading friends:', error);

        if (!offline) {
          toast({
            title: 'Unable to load friends',
            description: 'Please check your connection and try again.',
            variant: 'destructive',
          });
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user, friends.length, setCache, offline, toast]
  );

  useEffect(() => {
    if (!user || loadedRef.current) return;

    if (cachedData) {
      setFriends(cachedData);
      setLoading(false);
      loadedRef.current = true;
      return;
    }

    loadFriends();
  }, [user, cachedData, loadFriends]);

  useEffect(() => {
    const updateNetworkStatus = () => {
      setOffline(!navigator.onLine);
    };

    window.addEventListener('online', updateNetworkStatus);
    window.addEventListener('offline', updateNetworkStatus);

    return () => {
      window.removeEventListener('online', updateNetworkStatus);
      window.removeEventListener('offline', updateNetworkStatus);
    };
  }, []);

  // Resolve the other person in a friendship record.
  const getFriendPerson = useCallback(
    (friendship: Friend): User => {
      return friendship.requesterId === user?.id
        ? friendship.addressee
        : friendship.requester;
    },
    [user?.id]
  );

  const acceptedFriends = useMemo(
    () => friends.filter((item) => item.status === 'accepted'),
    [friends]
  );

  const incomingRequests = useMemo(
    () =>
      friends.filter(
        (item) =>
          item.status === 'pending' &&
          item.addresseeId === user?.id
      ),
    [friends, user?.id]
  );

  const outgoingRequests = useMemo(
    () =>
      friends.filter(
        (item) =>
          item.status === 'pending' &&
          item.requesterId === user?.id
      ),
    [friends, user?.id]
  );

  const filteredFriends = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();

    let result = acceptedFriends.filter((friendship) => {
      const person = getFriendPerson(friendship);

      if (!term) return true;

      return (
        (person.name || '').toLowerCase().includes(term) ||
        (person.username || '').toLowerCase().includes(term)
      );
    });

    if (sortMode === 'name') {
      result = [...result].sort((a, b) =>
        getFriendPerson(a).name.localeCompare(getFriendPerson(b).name)
      );
    } else {
      result = [...result].sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime()
      );
    }

    return result;
  }, [acceptedFriends, searchTerm, sortMode, getFriendPerson]);

  const filteredIncoming = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();

    return incomingRequests.filter((friendship) => {
      const person = getFriendPerson(friendship);

      return (
        !term ||
        (person.name || '').toLowerCase().includes(term) ||
        (person.username || '').toLowerCase().includes(term)
      );
    });
  }, [incomingRequests, searchTerm, getFriendPerson]);

  const filteredOutgoing = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();

    return outgoingRequests.filter((friendship) => {
      const person = getFriendPerson(friendship);

      return (
        !term ||
        (person.name || '').toLowerCase().includes(term) ||
        (person.username || '').toLowerCase().includes(term)
      );
    });
  }, [outgoingRequests, searchTerm, getFriendPerson]);

  // Search is only performed when the user types a search term.
  useEffect(() => {
    if (!searchTerm.trim()) {
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        setSearchLoading(true);

        const results = await dataService.searchUsers(searchTerm.trim());

        const existingIds = new Set(
          friends.map((friendship) =>
            friendship.requesterId === user?.id
              ? friendship.addresseeId
              : friendship.requesterId
          )
        );

        setSearchResults(
          results.filter(
            (person) =>
              person.id !== user?.id && !existingIds.has(person.id)
          )
        );
      } catch (error) {
        console.error('Error searching users:', error);

        if (navigator.onLine) {
          toast({
            title: 'Search failed',
            description: 'Please try again in a moment.',
            variant: 'destructive',
          });
        }
      } finally {
        setSearchLoading(false);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [searchTerm, friends, user?.id, toast]);

  const setBusy = (id: string, value: boolean) => {
    setBusyIds((previous) => ({ ...previous, [id]: value }));
  };

  const handleSendRequest = async (person: User) => {
    setBusy(person.id, true);

    try {
      await dataService.sendFriendRequest(person.id);

      toast({
        title: 'Request sent',
        description: `Your friend request was sent to ${person.name}.`,
      });

      setSearchResults((previous) =>
        previous.filter((item) => item.id !== person.id)
      );

      await loadFriends();
    } catch (error) {
      console.error('Error sending friend request:', error);

      toast({
        title: 'Could not send request',
        description: 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setBusy(person.id, false);
    }
  };

  const handleAcceptRequest = async (friendship: Friend) => {
    setBusy(friendship.id, true);

    try {
      await dataService.acceptFriendRequest(friendship.id);

      toast({
        title: 'Friend request accepted',
        description: `${getFriendPerson(friendship).name} is now your friend.`,
      });

      await loadFriends();
    } catch (error) {
      console.error('Error accepting friend request:', error);

      toast({
        title: 'Could not accept request',
        description: 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setBusy(friendship.id, false);
    }
  };

  const handleDeclineRequest = async (friendship: Friend) => {
    setBusy(friendship.id, true);

    try {
      // The existing dataService has no decline method.
      // Update the existing friendship record using its existing table.
      const { error } = await supabase
        .from('friends')
        .update({ status: 'declined' })
        .eq('id', friendship.id)
        .eq('addressee_id', user?.id);

      if (error) throw error;

      toast({
        title: 'Request declined',
        description: 'The friend request has been declined.',
      });

      await loadFriends();
    } catch (error) {
      console.error('Error declining friend request:', error);

      toast({
        title: 'Could not decline request',
        description: 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setBusy(friendship.id, false);
    }
  };

  const handleRemoveFriend = async () => {
    if (!confirmRemove) return;

    const { friendshipId, person } = confirmRemove;
    setBusy(friendshipId, true);

    try {
      await dataService.unfriend(friendshipId);

      toast({
        title: 'Friend removed',
        description: `${person.name} has been removed from your friends.`,
      });

      setConfirmRemove(null);
      await loadFriends();
      window.dispatchEvent(new CustomEvent('chatListUpdate'));
    } catch (error) {
      console.error('Error removing friend:', error);

      toast({
        title: 'Could not remove friend',
        description: 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setBusy(friendshipId, false);
    }
  };

  const handleOpenChat = async (person: User) => {
    if (!user?.id || openingChatRef.current) return;

    openingChatRef.current = true;
    setOpeningChatId(person.id);

    try {
      const { data: chatId, error } = await supabase.rpc(
        'get_or_create_direct_chat',
        { p_other_user_id: person.id }
      );

      if (error) throw error;

      navigate('/chat');

      window.setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('openChatWithUser', {
            detail: {
              userId: person.id,
              chatId,
            },
          })
        );
      }, 300);
    } catch (error) {
      console.error('Error opening chat:', error);

      toast({
        title: 'Unable to open chat',
        description: 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      openingChatRef.current = false;
      setOpeningChatId(null);
    }
  };

  const changeTab = (value: string) => {
    setActiveTab(value as FriendsTab);
    setSearchTerm('');
    setSearchResults([]);
  };

  const tabs = [
    {
      value: 'friends',
      label: 'Friends',
      count: acceptedFriends.length,
      icon: Users,
    },
    {
      value: 'requests',
      label: 'Requests',
      count: incomingRequests.length,
      icon: Clock,
    },
    {
      value: 'sent',
      label: 'Sent',
      count: outgoingRequests.length,
      icon: UserPlus,
    },
  ];

  const showSearchResults = searchTerm.trim().length > 0;

  const renderFriendRow = (friendship: Friend, index: number) => {
    const person = getFriendPerson(friendship);

    return (
      <article
        key={friendship.id}
        className="flex min-w-0 items-center gap-3 border-b border-border/30 px-3 py-3.5 last:border-0 sm:px-4"
      >
        <Link
          to={`/profile/${person.username}`}
          className="shrink-0 active:scale-[0.97]"
        >
          <PersonAvatar person={person} />
        </Link>

        <Link
          to={`/profile/${person.username}`}
          className="min-w-0 flex-1"
        >
          <PersonName person={person} />
          <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
            @{person.username}
          </p>
        </Link>

        <Button
          type="button"
          size="icon"
          onClick={() => handleOpenChat(person)}
          disabled={openingChatId === person.id}
          aria-label={`Message ${person.name}`}
          className="h-10 w-10 shrink-0 rounded-full shadow-sm shadow-primary/20"
        >
          {openingChatId === person.id ? (
            <RefreshCw className="h-[17px] w-[17px] animate-spin" />
          ) : (
            <MessageCircle className="h-[18px] w-[18px]" />
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => setConfirmRemove({
            friendshipId: friendship.id,
            person,
          })}
          aria-label={`Remove ${person.name}`}
          className="h-10 w-10 shrink-0 rounded-full border-border/50 bg-background/50"
        >
          <MoreHorizontal className="h-[18px] w-[18px]" />
        </Button>
      </article>
    );
  };

  const renderFriendCard = (friendship: Friend) => {
    const person = getFriendPerson(friendship);

    return (
      <article
        key={friendship.id}
        className={`flex min-w-0 flex-col rounded-[24px] p-4 ${SURFACE}`}
      >
        <div className="flex items-start justify-between gap-3">
          <Link to={`/profile/${person.username}`}>
            <PersonAvatar person={person} size="lg" />
          </Link>

          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setConfirmRemove({
              friendshipId: friendship.id,
              person,
            })}
            aria-label={`Remove ${person.name}`}
            className="h-9 w-9 rounded-full border-border/50"
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </div>

        <Link
          to={`/profile/${person.username}`}
          className="mt-3 min-w-0"
        >
          <PersonName person={person} large />
          <p className="mt-1 truncate text-[12px] text-muted-foreground">
            @{person.username}
          </p>
        </Link>

        <Button
          type="button"
          onClick={() => handleOpenChat(person)}
          disabled={openingChatId === person.id}
          className="mt-4 h-10 w-full rounded-full font-bold"
        >
          {openingChatId === person.id ? (
            <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <MessageCircle className="mr-2 h-4 w-4" />
          )}
          Message
        </Button>
      </article>
    );
  };

  const renderRequest = (friendship: Friend, outgoing = false) => {
    const person = getFriendPerson(friendship);
    const busy = !!busyIds[friendship.id];

    return (
      <article
        key={friendship.id}
        className="flex min-w-0 items-center gap-3 border-b border-border/30 px-3 py-3.5 last:border-0 sm:px-4"
      >
        <Link
          to={`/profile/${person.username}`}
          className="shrink-0"
        >
          <PersonAvatar person={person} />
        </Link>

        <Link
          to={`/profile/${person.username}`}
          className="min-w-0 flex-1"
        >
          <PersonName person={person} />
          <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
            @{person.username}
          </p>
        </Link>

        {outgoing ? (
          <span className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border/50 bg-muted/40 px-3 text-[11px] font-bold text-muted-foreground">
            <Clock className="h-3.5 w-3.5" />
            Pending
          </span>
        ) : (
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              size="icon"
              onClick={() => handleAcceptRequest(friendship)}
              disabled={busy}
              aria-label={`Accept ${person.name}'s request`}
              className="h-10 w-10 rounded-full"
            >
              {busy ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-[18px] w-[18px]" />
              )}
            </Button>

            <Button
              type="button"
              size="icon"
              variant="outline"
              onClick={() => handleDeclineRequest(friendship)}
              disabled={busy}
              aria-label={`Decline ${person.name}'s request`}
              className="h-10 w-10 rounded-full border-border/50"
            >
              <X className="h-[18px] w-[18px]" />
            </Button>
          </div>
        )}
      </article>
    );
  };

  return (
    <Layout>
      <div className="min-h-[100dvh] w-full bg-background pb-24">
        <div className="mx-auto w-full max-w-6xl px-3 pb-8 pt-4 sm:px-5 sm:pt-6 lg:px-8">
          {/* Page heading */}
          <header className="mb-5 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[17px] bg-primary text-primary-foreground shadow-md shadow-primary/20">
                <Users className="h-6 w-6" />
              </div>

              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted-foreground">
                  WizChat
                </p>
                <h1 className="text-[25px] font-extrabold leading-tight tracking-tight text-foreground sm:text-[29px]">
                  Friends
                </h1>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => loadFriends(true)}
              disabled={loading || refreshing || offline}
              aria-label="Refresh friends"
              className="h-11 w-11 shrink-0 rounded-full border-border/50 bg-card/70"
            >
              <RefreshCw
                className={`h-[18px] w-[18px] ${
                  refreshing ? 'animate-spin' : ''
                }`}
              />
            </Button>
          </header>

          {/* Summary panel */}
          <section
            className={`relative mb-5 overflow-hidden rounded-[26px] p-4 sm:p-5 ${SURFACE}`}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full bg-primary/10 blur-3xl"
            />

            <div className="relative flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-muted-foreground">
                  Your circle
                </p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-[30px] font-extrabold leading-none tracking-tight text-foreground">
                    {acceptedFriends.length}
                  </span>
                  <span className="text-[13px] font-semibold text-muted-foreground">
                    {acceptedFriends.length === 1 ? 'Friend' : 'Friends'}
                  </span>
                </div>
                <p className="mt-2 text-[12px] text-muted-foreground">
                  {incomingRequests.length > 0
                    ? `${incomingRequests.length} friend ${
                        incomingRequests.length === 1 ? 'request' : 'requests'
                      } waiting for you`
                    : 'Stay connected with your people'}
                </p>
              </div>

              <div className="flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-[20px] bg-primary/10">
                <Users className="h-7 w-7 text-primary" />
              </div>
            </div>

            {incomingRequests.length > 0 && (
              <button
                type="button"
                onClick={() => changeTab('requests')}
                className="relative mt-4 flex min-h-10 w-full items-center justify-between rounded-full bg-primary/10 px-4 text-left text-[12px] font-bold text-primary transition-colors hover:bg-primary/15"
              >
                <span className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4" />
                  Review friend requests
                </span>
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </section>

          {/* Search */}
          <div className="relative mb-4">
            <Search className="pointer-events-none absolute left-4 top-1/2 z-10 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />

            <Input
              ref={searchInputRef}
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search friends or find people..."
              aria-label="Search friends or people"
              className="h-[50px] rounded-[18px] border-border/50 bg-card/75 pl-11 pr-11 text-[14px] shadow-sm placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-primary/25"
            />

            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setSearchResults([]);
                  searchInputRef.current?.blur();
                }}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Search results */}
          {showSearchResults ? (
            <section className="mb-5">
              <div className="mb-3 flex items-center justify-between px-1">
                <h2 className="text-[14px] font-extrabold text-foreground">
                  People
                </h2>
                {searchLoading && (
                  <RefreshCw className="h-4 w-4 animate-spin text-primary" />
                )}
              </div>

              {searchLoading && searchResults.length === 0 ? (
                <LoadingState />
              ) : searchResults.length > 0 ? (
                <div className={`overflow-hidden rounded-[24px] ${SURFACE}`}>
                  {searchResults.map((person) => (
                    <div
                      key={person.id}
                      className="flex items-center gap-3 border-b border-border/30 px-3 py-3.5 last:border-0 sm:px-4"
                    >
                      <Link
                        to={`/profile/${person.username}`}
                        className="shrink-0"
                      >
                        <PersonAvatar person={person} />
                      </Link>

                      <Link
                        to={`/profile/${person.username}`}
                        className="min-w-0 flex-1"
                      >
                        <PersonName person={person} />
                        <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                          @{person.username}
                        </p>
                      </Link>

                      <Button
                        type="button"
                        onClick={() => handleSendRequest(person)}
                        disabled={!!busyIds[person.id]}
                        className="h-10 shrink-0 rounded-full px-4 text-[12px] font-bold"
                      >
                        {busyIds[person.id] ? (
                          <RefreshCw className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            <UserPlus className="mr-1.5 h-4 w-4" />
                            Add
                          </>
                        )}
                      </Button>
                    </div>
                  ))}
                </div>
              ) : !searchLoading ? (
                <EmptyState
                  icon={Search}
                  title="No people found"
                  description="Try another name or username."
                />
              ) : null}
            </section>
          ) : (
            <>
              {/* Tabs and controls */}
              <Tabs
                value={activeTab}
                onValueChange={changeTab}
                className="w-full"
              >
                <div className="mb-4 flex w-full items-center justify-between gap-2">
                  <TabsList className="grid h-[46px] min-w-0 flex-1 grid-cols-3 rounded-full border border-border/40 bg-muted/60 p-1">
                    {tabs.map((tab) => {
                      const Icon = tab.icon;

                      return (
                        <TabsTrigger
                          key={tab.value}
                          value={tab.value}
                          className="flex min-w-0 items-center gap-1.5 rounded-full px-2 text-[11px] font-bold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm sm:gap-2 sm:text-[13px]"
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                          <span className="truncate">{tab.label}</span>
                          <span className="text-[10px] opacity-75">
                            {tab.count}
                          </span>
                        </TabsTrigger>
                      );
                    })}
                  </TabsList>
                </div>

                {/* Friends tab */}
                <TabsContent value="friends" className="mt-0">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-[13px] font-bold text-muted-foreground">
                      {filteredFriends.length}{' '}
                      {filteredFriends.length === 1 ? 'person' : 'people'}
                    </p>

                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <ArrowUpDown className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                        <select
                          value={sortMode}
                          onChange={(event) =>
                            setSortMode(event.target.value as SortMode)
                          }
                          aria-label="Sort friends"
                          className="h-9 appearance-none rounded-full border border-border/50 bg-card/75 pl-8 pr-3 text-[11px] font-bold text-foreground outline-none"
                        >
                          <option value="recent">Recent</option>
                          <option value="name">A–Z</option>
                        </select>
                      </div>

                      <div className="flex h-9 items-center rounded-full border border-border/50 bg-card/75 p-1">
                        <button
                          type="button"
                          onClick={() => setViewMode('list')}
                          aria-label="List view"
                          aria-pressed={viewMode === 'list'}
                          className={`flex h-7 w-8 items-center justify-center rounded-full ${
                            viewMode === 'list'
                              ? 'bg-primary text-primary-foreground'
                              : 'text-muted-foreground'
                          }`}
                        >
                          <List className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setViewMode('grid')}
                          aria-label="Grid view"
                          aria-pressed={viewMode === 'grid'}
                          className={`flex h-7 w-8 items-center justify-center rounded-full ${
                            viewMode === 'grid'
                              ? 'bg-primary text-primary-foreground'
                              : 'text-muted-foreground'
                          }`}
                        >
                          <LayoutGrid className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {loading ? (
                    <LoadingState />
                  ) : filteredFriends.length === 0 ? (
                    <EmptyState
                      icon={Users}
                      title="Your circle starts here"
                      description={
                        searchTerm
                          ? 'No friends match your search.'
                          : 'Find people you know and add them to your WizChat circle.'
                      }
                      action={
                        !searchTerm ? (
                          <Button
                            type="button"
                            onClick={() => searchInputRef.current?.focus()}
                            className="h-10 rounded-full px-5 font-bold"
                          >
                            <UserPlus className="mr-2 h-4 w-4" />
                            Find people
                          </Button>
                        ) : undefined
                      }
                    />
                  ) : viewMode === 'list' ? (
                    <div className={`overflow-hidden rounded-[24px] ${SURFACE}`}>
                      {filteredFriends.map(renderFriendRow)}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                      {filteredFriends.map(renderFriendCard)}
                    </div>
                  )}
                </TabsContent>

                {/* Incoming requests tab */}
                <TabsContent value="requests" className="mt-0">
                  <div className="mb-3 px-1">
                    <p className="text-[13px] font-bold text-muted-foreground">
                      {filteredIncoming.length}{' '}
                      {filteredIncoming.length === 1
                        ? 'request'
                        : 'requests'}{' '}
                      waiting for you
                    </p>
                  </div>

                  {loading ? (
                    <LoadingState />
                  ) : filteredIncoming.length === 0 ? (
                    <EmptyState
                      icon={UserCheck}
                      title="All caught up"
                      description="When someone sends you a friend request, it will appear here."
                    />
                  ) : (
                    <div className={`overflow-hidden rounded-[24px] ${SURFACE}`}>
                      {filteredIncoming.map((friendship) =>
                        renderRequest(friendship)
                      )}
                    </div>
                  )}
                </TabsContent>

                {/* Sent requests tab */}
                <TabsContent value="sent" className="mt-0">
                  <div className="mb-3 px-1">
                    <p className="text-[13px] font-bold text-muted-foreground">
                      {filteredOutgoing.length}{' '}
                      {filteredOutgoing.length === 1
                        ? 'pending request'
                        : 'pending requests'}
                    </p>
                  </div>

                  {loading ? (
                    <LoadingState />
                  ) : filteredOutgoing.length === 0 ? (
                    <EmptyState
                      icon={UserPlus}
                      title="No sent requests"
                      description="Friend requests you send will appear here until they are accepted."
                    />
                  ) : (
                    <div className={`overflow-hidden rounded-[24px] ${SURFACE}`}>
                      {filteredOutgoing.map((friendship) =>
                        renderRequest(friendship, true)
                      )}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </>
          )}

          {/* Offline indicator */}
          {offline && (
            <div className="mt-5 flex items-center justify-center gap-2 rounded-full border border-border/40 bg-muted/50 px-4 py-2.5 text-[11px] font-semibold text-muted-foreground">
              <WifiOff className="h-4 w-4" />
              You're offline. Saved friends are shown when available.
            </div>
          )}
        </div>
      </div>

      {/* Remove friend confirmation */}
      <ConfirmationDialog
        open={!!confirmRemove}
        onOpenChange={(open) => {
          if (!open) setConfirmRemove(null);
        }}
        title="Remove friend?"
        description={
          confirmRemove
            ? `Are you sure you want to remove ${confirmRemove.person.name} from your friends?`
            : 'Are you sure you want to remove this friend?'
        }
        confirmText="Remove friend"
        cancelText="Keep friend"
        variant="destructive"
        onConfirm={handleRemoveFriend}
      />
    </Layout>
  );
};

export default Friends;
