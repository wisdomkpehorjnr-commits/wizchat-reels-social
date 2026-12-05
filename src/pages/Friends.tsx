import VerifiedBadge from '@/components/VerifiedBadge';
import {
  memo,
  useMemo,
  useState,
  useEffect,
  useRef,
  useCallback,
  type ElementType,
} from 'react';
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
  UserRound,
  RefreshCw,
  MoreHorizontal,
  Copy,
  LayoutGrid,
  List,
  ArrowUpDown,
  ChevronDown,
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
      JSON.stringify({ data: friends, timestamp: Date.now() })
    );
    friendsStore.friends = friends;
    friendsStore.lastFetchTime = Date.now();
  } catch {}
};

/* ------------------------------------------------------------------ */
/* Surfaces.                                                           */
/* SURFACE = cheap translucent tint + hairline border (used on every   */
/*           card/row — no per-card backdrop blur, which was the main  */
/*           source of scroll jank on lower-end devices).              */
/* ------------------------------------------------------------------ */

const SURFACE =
  'border border-border/45 bg-card/75 shadow-sm shadow-muted-foreground/[0.05]';

const GLASS_STRONG =
  'border border-border/40 bg-background/60 backdrop-blur-2xl';

const PANEL = `overflow-hidden rounded-[22px] ${SURFACE} shadow-sm shadow-muted-foreground/[0.06]`;
const CARD = `rounded-[22px] ${SURFACE} shadow-sm shadow-muted-foreground/[0.06]`;

type FriendsTab = 'friends' | 'pending' | 'sent';
type SortKey = 'recent' | 'name' | 'following';

const sortLabels: Record<SortKey, string> = {
  recent: 'Recently added',
  name: 'Name',
  following: 'Following',
};

const getInitials = (name?: string | null) => {
  if (!name) return 'W';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
};

const getFriendUser = (friend: Friend): User | null => {
  const value = (friend as any).friend || (friend as any).user;
  return value || null;
};

const getFriendId = (friend: Friend): string => {
  const person = getFriendUser(friend);
  return (
    person?.id ||
    (friend as any).friend_id ||
    (friend as any).user_id ||
    (friend as any).id ||
    ''
  );
};

const getFriendName = (friend: Friend): string => {
  const person = getFriendUser(friend);
  return person?.name || person?.username || 'WizChat user';
};

const getFriendAvatar = (friend: Friend): string | undefined => {
  const person = getFriendUser(friend);
  return person?.avatar || (person as any)?.photoURL || undefined;
};

const getFriendUsername = (friend: Friend): string => {
  const person = getFriendUser(friend);
  return person?.username || '';
};

const getFriendDate = (friend: Friend): number => {
  const date =
    (friend as any).created_at ||
    (friend as any).createdAt ||
    (friend as any).updated_at;
  return date ? new Date(date).getTime() : 0;
};

const isVerified = (person: any) =>
  Boolean(person?.is_verified || person?.verified || person?.isVerified);

const getStatusLabel = (person: any) => {
  if (person?.is_online || person?.isOnline || person?.online) return 'Online';
  return 'On WizChat';
};

/* ------------------------------------------------------------------ */
/* Shared native-style controls                                        */
/* ------------------------------------------------------------------ */

const IconButton = ({
  icon: Icon,
  label,
  onClick,
  disabled,
  className = '',
}: {
  icon: ElementType;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={onClick}
    className={`wiz-tap flex h-10 w-10 shrink-0 touch-manipulation items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground active:scale-95 disabled:opacity-40 ${className}`}
  >
    <Icon className="h-[19px] w-[19px]" />
  </button>
);

const AvatarWithStatus = ({
  person,
  size = 'md',
}: {
  person: any;
  size?: 'sm' | 'md' | 'lg';
}) => {
  const sizeClass =
    size === 'lg'
      ? 'h-[58px] w-[58px]'
      : size === 'sm'
        ? 'h-10 w-10'
        : 'h-[50px] w-[50px]';

  const avatar = person?.avatar || person?.photoURL;
  const name = person?.name || person?.username || 'WizChat user';
  const online = Boolean(
    person?.is_online || person?.isOnline || person?.online
  );

  return (
    <div className="relative shrink-0">
      <Avatar className={`${sizeClass} border-2 border-background shadow-sm`}>
        <AvatarImage src={avatar} />
        <AvatarFallback className="bg-primary/10 font-bold text-primary">
          {getInitials(name)}
        </AvatarFallback>
      </Avatar>
      {online && (
        <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-[2.5px] border-background bg-emerald-500" />
      )}
    </div>
  );
};

const SectionHeading = ({
  title,
  count,
  action,
}: {
  title: string;
  count?: number;
  action?: React.ReactNode;
}) => (
  <div className="flex min-h-10 items-center justify-between gap-3 px-1">
    <div className="flex min-w-0 items-center gap-2">
      <h2 className="text-[15px] font-extrabold tracking-tight text-foreground">
        {title}
      </h2>
      {typeof count === 'number' && (
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold tabular-nums text-primary">
          {count}
        </span>
      )}
    </div>
    {action}
  </div>
);

const EmptyState = ({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: ElementType;
  title: string;
  description: string;
  action?: React.ReactNode;
}) => (
  <div className="flex min-h-[250px] flex-col items-center justify-center px-6 py-10 text-center">
    <div className="mb-4 flex h-[68px] w-[68px] items-center justify-center rounded-[24px] bg-primary/10 text-primary">
      <Icon className="h-8 w-8" strokeWidth={1.8} />
    </div>
    <h3 className="text-[17px] font-extrabold tracking-tight text-foreground">
      {title}
    </h3>
    <p className="mt-1.5 max-w-[280px] text-[13px] leading-5 text-muted-foreground">
      {description}
    </p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);

/* ------------------------------------------------------------------ */
/* Friend row                                                          */
/* ------------------------------------------------------------------ */

const FriendRow = memo(
  ({
    friend,
    index,
    onMessage,
    onRemove,
    onMore,
  }: {
    friend: Friend;
    index: number;
    onMessage: (friend: Friend) => void;
    onRemove: (friend: Friend) => void;
    onMore: (friend: Friend, person: User) => void;
  }) => {
    const person = getFriendUser(friend);
    if (!person) return null;

    return (
      <article
        style={{ animationDelay: `${Math.min(index, 8) * 20}ms` }}
        className="wiz-rise flex select-none items-center gap-3 border-b border-border/25 px-3.5 py-3 transition-colors duration-150 last:border-b-0 active:bg-muted/40"
      >
        <Link
          to={`/profile/${person.username || person.id}`}
          className="flex min-w-0 flex-1 items-center gap-3"
        >
          <AvatarWithStatus person={person} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[14px] font-bold text-foreground">
                {person.name || person.username || 'WizChat user'}
              </span>
              {isVerified(person) && (
                <VerifiedBadge className="h-4 w-4 shrink-0" />
              )}
            </div>
            <p className="mt-0.5 truncate text-[12px] font-medium text-muted-foreground">
              {person.username ? `@${person.username}` : getStatusLabel(person)}
            </p>
          </div>
        </Link>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onMessage(friend)}
            className="wiz-tap flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary transition-colors hover:bg-primary/15 active:scale-95"
            aria-label={`Message ${person.name || 'friend'}`}
          >
            <MessageSquareText className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => onMore(friend, person)}
            aria-label={`More options for ${person.name}`}
            className={`wiz-tap flex h-10 w-10 shrink-0 touch-manipulation items-center justify-center rounded-2xl text-muted-foreground/70 ${SURFACE}`}
          >
            <MoreHorizontal className="h-[18px] w-[18px]" />
          </button>
        </div>
      </article>
    );
  }
);

FriendRow.displayName = 'FriendRow';

/* ------------------------------------------------------------------ */
/* Request row                                                         */
/* ------------------------------------------------------------------ */

const RequestRow = memo(
  ({
    friend,
    index,
    type,
    onAccept,
    onDecline,
    loading,
  }: {
    friend: Friend;
    index: number;
    type: 'incoming' | 'sent';
    onAccept: (friend: Friend) => void;
    onDecline: (friend: Friend) => void;
    loading: boolean;
  }) => {
    const person = getFriendUser(friend);
    if (!person) return null;

    return (
      <article
        style={{ animationDelay: `${Math.min(index, 8) * 20}ms` }}
        className="wiz-rise flex items-center gap-3 border-b border-border/25 px-3.5 py-3 last:border-b-0"
      >
        <Link
          to={`/profile/${person.username || person.id}`}
          className="flex min-w-0 flex-1 items-center gap-3"
        >
          <AvatarWithStatus person={person} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[14px] font-bold text-foreground">
                {person.name || person.username || 'WizChat user'}
              </span>
              {isVerified(person) && (
                <VerifiedBadge className="h-4 w-4 shrink-0" />
              )}
            </div>
            <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
              {type === 'incoming' ? 'Wants to be your friend' : 'Request sent'}
            </p>
          </div>
        </Link>

        {type === 'incoming' ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => onAccept(friend)}
              className="wiz-tap flex h-9 items-center justify-center gap-1.5 rounded-full bg-primary px-3 text-[12px] font-bold text-primary-foreground shadow-sm transition-transform active:scale-95 disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              Accept
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => onDecline(friend)}
              className="wiz-tap flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground transition-transform active:scale-95 disabled:opacity-50"
              aria-label="Decline request"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={loading}
            onClick={() => onDecline(friend)}
            className="wiz-tap flex h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-[12px] font-bold text-muted-foreground transition-transform active:scale-95 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
            Cancel
          </button>
        )}
      </article>
    );
  }
);

RequestRow.displayName = 'RequestRow';

/* ------------------------------------------------------------------ */
/* Suggestions row                                                     */
/* ------------------------------------------------------------------ */

const SuggestionRow = memo(
  ({
    person,
    index,
    onAdd,
    loading,
  }: {
    person: User;
    index: number;
    onAdd: (person: User) => void;
    loading: boolean;
  }) => (
    <article
      style={{ animationDelay: `${Math.min(index, 8) * 20}ms` }}
      className="wiz-rise flex items-center gap-3 border-b border-border/25 px-3.5 py-3 last:border-b-0"
    >
      <Link
        to={`/profile/${person.username || person.id}`}
        className="flex min-w-0 flex-1 items-center gap-3"
      >
        <AvatarWithStatus person={person} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[14px] font-bold text-foreground">
              {person.name || person.username || 'WizChat user'}
            </span>
            {isVerified(person) && (
              <VerifiedBadge className="h-4 w-4 shrink-0" />
            )}
          </div>
          <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
            {person.username ? `@${person.username}` : 'Suggested for you'}
          </p>
        </div>
      </Link>

      <button
        type="button"
        disabled={loading}
        onClick={() => onAdd(person)}
        className="wiz-tap flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 text-[12px] font-bold text-primary-foreground shadow-sm transition-transform active:scale-95 disabled:opacity-50"
      >
        <UserPlus className="h-4 w-4" />
        Add
      </button>
    </article>
  )
);

SuggestionRow.displayName = 'SuggestionRow';

/* ------------------------------------------------------------------ */
/* Loading skeleton                                                    */
/* ------------------------------------------------------------------ */

const FriendsSkeleton = () => (
  <div className="space-y-3 p-4">
    {[1, 2, 3, 4, 5].map((item) => (
      <div key={item} className="flex items-center gap-3 py-2">
        <Skeleton className="h-[50px] w-[50px] rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3.5 w-32 rounded-full" />
          <Skeleton className="h-3 w-24 rounded-full" />
        </div>
        <Skeleton className="h-9 w-9 rounded-full" />
      </div>
    ))}
  </div>
);

/* ------------------------------------------------------------------ */
/* Main Friends page                                                   */
/* ------------------------------------------------------------------ */

const Friends = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [friends, setFriends] = useState<Friend[]>([]);
  const [pendingRequests, setPendingRequests] = useState<Friend[]>([]);
  const [sentRequests, setSentRequests] = useState<Friend[]>([]);
  const [suggestions, setSuggestions] = useState<User[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<FriendsTab>('friends');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [sortBy, setSortBy] = useState<SortKey>('recent');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [showSortMenu, setShowSortMenu] = useState(false);

  const [selectedFriend, setSelectedFriend] = useState<Friend | null>(null);
  const [showRemoveDialog, setShowRemoveDialog] = useState(false);
  const [showMoreDialog, setShowMoreDialog] = useState(false);

  const searchRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);

  const { getCachedData, setCachedData } = useCache();
  const { saveTabData, getTabData } = useTabCache('friends');

  const loadFriends = useCallback(
    async (forceRefresh = false) => {
      if (!user?.id) {
        setLoading(false);
        return;
      }

      try {
        if (!forceRefresh) {
          const cached = getTabData('friends') || getCachedData(FRIENDS_CACHE_KEY);
          if (cached?.friends && mountedRef.current) {
            setFriends(cached.friends);
            setPendingRequests(cached.pendingRequests || []);
            setSentRequests(cached.sentRequests || []);
            setSuggestions(cached.suggestions || []);
            setLoading(false);
          } else if (friendsStore.friends.length) {
            setFriends(friendsStore.friends);
            setLoading(false);
          }
        }

        const [friendsResult, requestsResult, sentResult, suggestionsResult] =
          await Promise.allSettled([
            dataService.getFriends(user.id),
            dataService.getFriendRequests(user.id),
            dataService.getSentFriendRequests(user.id),
            ProfileService.getSuggestedUsers(user.id),
          ]);

        if (!mountedRef.current) return;

        const nextFriends =
          friendsResult.status === 'fulfilled' ? friendsResult.value || [] : [];
        const nextRequests =
          requestsResult.status === 'fulfilled' ? requestsResult.value || [] : [];
        const nextSent =
          sentResult.status === 'fulfilled' ? sentResult.value || [] : [];
        const nextSuggestions =
          suggestionsResult.status === 'fulfilled'
            ? suggestionsResult.value || []
            : [];

        setFriends(nextFriends);
        setPendingRequests(nextRequests);
        setSentRequests(nextSent);
        setSuggestions(nextSuggestions);

        saveFriendsToCache(nextFriends);

        const cachePayload = {
          friends: nextFriends,
          pendingRequests: nextRequests,
          sentRequests: nextSent,
          suggestions: nextSuggestions,
          timestamp: Date.now(),
        };

        saveTabData('friends', cachePayload);
        setCachedData(FRIENDS_CACHE_KEY, cachePayload);
      } catch (error) {
        console.error('Error loading friends:', error);
        toast({
          title: 'Could not refresh friends',
          description: 'Your saved friends will remain available if cached.',
          variant: 'destructive',
        });
      } finally {
        if (mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [user?.id, getTabData, getCachedData, saveTabData, setCachedData, toast]
  );

  useEffect(() => {
    mountedRef.current = true;
    loadFriends();

    return () => {
      mountedRef.current = false;
    };
  }, [loadFriends]);

  useEffect(() => {
    if (!user?.id) return;

    const channel = supabase
      .channel(`friends-page-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'friendships',
        },
        () => {
          loadFriends(true);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, loadFriends]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadFriends(true);
  };

  const handleMessage = (friend: Friend) => {
    const person = getFriendUser(friend);
    if (!person?.id) return;
    navigate(`/chat?user=${person.id}`);
  };

  const handleRemoveFriend = async () => {
    if (!selectedFriend || !user?.id) return;

    const friendId = getFriendId(selectedFriend);
    if (!friendId) return;

    setActionLoading(friendId);

    try {
      await dataService.removeFriend(user.id, friendId);

      const updated = friends.filter(
        (friend) => getFriendId(friend) !== friendId
      );

      setFriends(updated);
      saveFriendsToCache(updated);

      toast({
        title: 'Friend removed',
        description: 'This person has been removed from your friends.',
      });

      setShowRemoveDialog(false);
      setSelectedFriend(null);
    } catch (error) {
      console.error('Error removing friend:', error);
      toast({
        title: 'Unable to remove friend',
        description: 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleMore = (friend: Friend, person: User) => {
    setSelectedFriend(friend);
    setShowMoreDialog(true);
  };

  const handleAcceptRequest = async (friend: Friend) => {
    const id = getFriendId(friend);
    if (!id || !user?.id) return;

    setActionLoading(id);

    try {
      await dataService.acceptFriendRequest(user.id, id);

      setPendingRequests((previous) =>
        previous.filter((item) => getFriendId(item) !== id)
      );

      await loadFriends(true);

      toast({
        title: 'Friend request accepted',
        description: 'You are now friends on WizChat.',
      });
    } catch (error) {
      console.error('Error accepting friend request:', error);
      toast({
        title: 'Could not accept request',
        description: 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeclineRequest = async (friend: Friend) => {
    const id = getFriendId(friend);
    if (!id || !user?.id) return;

    setActionLoading(id);

    try {
      await dataService.rejectFriendRequest(user.id, id);

      setPendingRequests((previous) =>
        previous.filter((item) => getFriendId(item) !== id)
      );

      setSentRequests((previous) =>
        previous.filter((item) => getFriendId(item) !== id)
      );

      toast({
        title: 'Request removed',
      });
    } catch (error) {
      console.error('Error removing request:', error);
      toast({
        title: 'Could not remove request',
        description: 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleAddFriend = async (person: User) => {
    if (!user?.id || !person.id) return;

    setActionLoading(person.id);

    try {
      await dataService.sendFriendRequest(user.id, person.id);

      setSuggestions((previous) =>
        previous.filter((item) => item.id !== person.id)
      );

      await loadFriends(true);

      toast({
        title: 'Friend request sent',
        description: `Your request was sent to ${person.name || 'this user'}.`,
      });
    } catch (error) {
      console.error('Error sending friend request:', error);
      toast({
        title: 'Could not send request',
        description: 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleCopyUsername = async () => {
    const person = selectedFriend ? getFriendUser(selectedFriend) : null;
    const username = person?.username;
    if (!username) return;

    try {
      await navigator.clipboard.writeText(`@${username}`);
      toast({ title: 'Username copied' });
    } catch {
      toast({
        title: 'Could not copy username',
        description: `@${username}`,
      });
    }

    setShowMoreDialog(false);
  };

  const filteredFriends = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = friends.filter((friend) => {
      const person = getFriendUser(friend);
      if (!person) return false;

      if (!query) return true;

      return (
        (person.name || '').toLowerCase().includes(query) ||
        (person.username || '').toLowerCase().includes(query)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'name') {
        return getFriendName(a).localeCompare(getFriendName(b));
      }

      if (sortBy === 'following') {
        return Number(Boolean((b as any).is_following)) -
          Number(Boolean((a as any).is_following));
      }

      return getFriendDate(b) - getFriendDate(a);
    });
  }, [friends, searchQuery, sortBy]);

  const filteredRequests = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return pendingRequests.filter((friend) => {
      const person = getFriendUser(friend);
      if (!person) return false;

      return (
        !query ||
        (person.name || '').toLowerCase().includes(query) ||
        (person.username || '').toLowerCase().includes(query)
      );
    });
  }, [pendingRequests, searchQuery]);

  const filteredSent = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return sentRequests.filter((friend) => {
      const person = getFriendUser(friend);
      if (!person) return false;

      return (
        !query ||
        (person.name || '').toLowerCase().includes(query) ||
        (person.username || '').toLowerCase().includes(query)
      );
    });
  }, [sentRequests, searchQuery]);

  const filteredSuggestions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return suggestions.filter((person) => {
      return (
        !query ||
        (person.name || '').toLowerCase().includes(query) ||
        (person.username || '').toLowerCase().includes(query)
      );
    });
  }, [suggestions, searchQuery]);

  const pendingCount = pendingRequests.length;

  const startRemove = (friend: Friend) => {
    setSelectedFriend(friend);
    setShowRemoveDialog(true);
    setShowMoreDialog(false);
  };

  const currentTabCount =
    activeTab === 'friends'
      ? friends.length
      : activeTab === 'pending'
        ? pendingRequests.length
        : sentRequests.length;

  const openAddFriends = () => {
    setActiveTab('friends');
    setShowSuggestions(true);
    searchRef.current?.focus();
  };

  return (
    <Layout>
      <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-background text-foreground">
        <style>{`
          @keyframes wiz-rise {
            from { opacity: 0; transform: translateY(7px); }
            to { opacity: 1; transform: translateY(0); }
          }
          @keyframes wiz-drift {
            0%, 100% { transform: translate3d(0, 0, 0); }
            50% { transform: translate3d(14px, 18px, 0); }
          }
          .wiz-rise { animation: wiz-rise .24s ease-out both; }
          .wiz-drift { animation: wiz-drift 18s ease-in-out infinite; }
          .wiz-tap { -webkit-tap-highlight-color: transparent; }
          .wiz-scroll { scrollbar-width: none; }
          .wiz-scroll::-webkit-scrollbar { display: none; }
          @media (prefers-reduced-motion: reduce) {
            .wiz-rise, .wiz-drift { animation: none !important; }
          }
        `}</style>

        {/* Ambient light behind the glass — no grain overlay (it forced a
            full-page recomposite on every scroll frame). */}
        <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
          <div className="wiz-drift absolute -left-32 -top-32 h-[30rem] w-[30rem] rounded-full bg-primary/[0.07] blur-[100px]" />
          <div
            className="wiz-drift absolute -right-28 top-1/4 h-[26rem] w-[26rem] rounded-full bg-primary/[0.05] blur-[100px]"
            style={{ animationDelay: '-9s' }}
          />
          <div
            className="wiz-drift absolute bottom-0 left-1/3 h-[24rem] w-[24rem] rounded-full bg-muted-foreground/[0.035] blur-[100px]"
            style={{ animationDelay: '-18s' }}
          />
        </div>

        <div className="relative z-10 flex min-h-[100dvh] w-full items-start">
          {/* ---------------- Desktop glass sidebar ---------------- */}
          <aside
            className={`hidden`}
            style={{ paddingTop: 'calc(1.5rem + env(safe-area-inset-top, 0px))' }}
          >
            <div className="flex select-none items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[17px] font-black tracking-tight">Friends</p>
                <p className="text-[11px] font-medium text-muted-foreground">
                  Your WizChat circle
                </p>
              </div>
            </div>

            <section className={`relative overflow-hidden rounded-[22px] p-4 ${SURFACE}`}>
              <div
                aria-hidden
                className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full bg-primary/20 blur-3xl"
              />
              <p className="relative text-[11px] font-bold uppercase tracking-[0.13em] text-muted-foreground">
                Your circle
              </p>
              <p className="relative mt-2 text-3xl font-black tabular-nums">
                {friends.length}
              </p>
              <p className="relative mt-1 text-xs text-muted-foreground">
                Friends connected on WizChat
              </p>
            </section>
          </aside>

          {/* ---------------- Main column ---------------- */}
          <div className="min-w-0 w-full flex-1">
            <Tabs
              value={activeTab}
              onValueChange={(value) => setActiveTab(value as FriendsTab)}
              className="w-full"
            >
              {/* ---------------- Sticky header ---------------- */}
              <div
                className={`wiz-bar sticky top-0 z-30 transition-[background-color,border-color] duration-300 ${
                  'border-b border-border/20 bg-background/80'
                }`}
                style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
              >
                <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-8">
                  <header className="flex select-none items-center justify-between gap-3 pb-3 pt-3">
                    <div className="min-w-0">
                      <h1 className="text-[25px] font-extrabold leading-8 tracking-tight text-foreground">
                        Friends
                      </h1>
                      <p className="mt-0.5 text-[12px] font-medium text-muted-foreground">
                        Your people, all in one place
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <IconButton
                        icon={RefreshCw}
                        label="Refresh friends"
                        onClick={handleRefresh}
                        disabled={refreshing}
                        className={refreshing ? '[&_svg]:animate-spin' : ''}
                      />
                      <button
                        type="button"
                        onClick={openAddFriends}
                        className="wiz-tap flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-[12px] font-extrabold text-primary-foreground shadow-md shadow-primary/15 transition-transform active:scale-95"
                      >
                        <UserPlus className="h-[17px] w-[17px]" />
                        <span>Add</span>
                      </button>
                    </div>
                  </header>

                  {/* Search */}
                  <div className="relative pb-3">
                    <Search className="pointer-events-none absolute left-4 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-muted-foreground" />
                    <Input
                      ref={searchRef}
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                      placeholder="Search friends..."
                      className="h-[46px] rounded-full border border-border/40 bg-muted/55 pl-11 pr-11 text-[13px] font-medium shadow-none placeholder:text-muted-foreground/75 focus-visible:ring-2 focus-visible:ring-primary/25"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {/* Native-style tab switcher */}
                  <TabsList className="grid h-[46px] w-full grid-cols-3 gap-1 rounded-[16px] bg-muted/70 p-1">
                    <TabsTrigger
                      value="friends"
                      className="h-full rounded-[12px] text-[12px] font-bold data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
                    >
                      Friends
                      <span className="ml-1.5 text-[10px] opacity-70">
                        {friends.length}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="pending"
                      className="h-full rounded-[12px] text-[12px] font-bold data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
                    >
                      Requests
                      {pendingCount > 0 && (
                        <span className="ml-1.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-extrabold text-primary-foreground">
                          {pendingCount > 99 ? '99+' : pendingCount}
                        </span>
                      )}
                    </TabsTrigger>
                    <TabsTrigger
                      value="sent"
                      className="h-full rounded-[12px] text-[12px] font-bold data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
                    >
                      Sent
                      <span className="ml-1.5 text-[10px] opacity-70">
                        {sentRequests.length}
                      </span>
                    </TabsTrigger>
                  </TabsList>
                </div>
              </div>

              {/* ---------------- Page content ---------------- */}
              <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] pt-4 sm:px-6 lg:px-8">
                {/* ---------------- Friends tab ---------------- */}
                <TabsContent value="friends" className="mt-0 space-y-5">
                  {/* Quick stats */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className={`${CARD} flex items-center gap-3 p-3.5`}>
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-primary/10 text-primary">
                        <Users className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[20px] font-black leading-6 tabular-nums">
                          {friends.length}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] font-semibold text-muted-foreground">
                          Friends
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveTab('pending')}
                      className={`${CARD} flex items-center gap-3 p-3.5 text-left transition-colors active:bg-muted/50`}
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-amber-500/10 text-amber-600 dark:text-amber-400">
                        <UserRoundPlus className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[20px] font-black leading-6 tabular-nums">
                          {pendingCount}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] font-semibold text-muted-foreground">
                          New requests
                        </p>
                      </div>
                      <ChevronDown className="h-4 w-4 -rotate-90 text-muted-foreground" />
                    </button>
                  </div>

                  {/* Friend list toolbar */}
                  <section className="space-y-2">
                    <SectionHeading
                      title="My friends"
                      count={filteredFriends.length}
                      action={
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setShowSortMenu((previous) => !previous)
                            }
                            className="wiz-tap flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-bold text-muted-foreground hover:bg-muted/70"
                          >
                            <ArrowUpDown className="h-3.5 w-3.5" />
                            Sort
                          </button>
                          <div className="flex h-9 items-center rounded-full bg-muted/70 p-1">
                            <button
                              type="button"
                              onClick={() => setViewMode('list')}
                              aria-label="List view"
                              className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                                viewMode === 'list'
                                  ? 'bg-background text-primary shadow-sm'
                                  : 'text-muted-foreground'
                              }`}
                            >
                              <List className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setViewMode('grid')}
                              aria-label="Grid view"
                              className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                                viewMode === 'grid'
                                  ? 'bg-background text-primary shadow-sm'
                                  : 'text-muted-foreground'
                              }`}
                            >
                              <LayoutGrid className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      }
                    />

                    {showSortMenu && (
                      <div className={`${CARD} flex flex-wrap gap-2 p-2`}>
                        {(Object.keys(sortLabels) as SortKey[]).map((key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setSortBy(key);
                              setShowSortMenu(false);
                            }}
                            className={`rounded-full px-3 py-2 text-[11px] font-bold transition-colors ${
                              sortBy === key
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {sortLabels[key]}
                          </button>
                        ))}
                      </div>
                    )}

                    {loading ? (
                      <div className={PANEL}>
                        <FriendsSkeleton />
                      </div>
                    ) : filteredFriends.length === 0 ? (
                      <div className={PANEL}>
                        <EmptyState
                          icon={searchQuery ? Search : Users}
                          title={
                            searchQuery
                              ? 'No friends found'
                              : 'Your circle starts here'
                          }
                          description={
                            searchQuery
                              ? 'Try another name or username.'
                              : 'Add people you know and start building your WizChat circle.'
                          }
                          action={
                            !searchQuery ? (
                              <Button
                                onClick={openAddFriends}
                                className="h-10 rounded-full px-5 text-xs font-bold"
                              >
                                <UserPlus className="mr-2 h-4 w-4" />
                                Find friends
                              </Button>
                            ) : undefined
                          }
                        />
                      </div>
                    ) : viewMode === 'list' ? (
                      <div className={PANEL}>
                        {filteredFriends.map((friend, index) => (
                          <FriendRow
                            key={getFriendId(friend) || index}
                            friend={friend}
                            index={index}
                            onMessage={handleMessage}
                            onRemove={startRemove}
                            onMore={handleMore}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                        {filteredFriends.map((friend, index) => {
                          const person = getFriendUser(friend);
                          if (!person) return null;

                          return (
                            <article
                              key={getFriendId(friend) || index}
                              className={`${CARD} flex min-w-0 flex-col items-center px-3 py-4 text-center`}
                            >
                              <Link
                                to={`/profile/${person.username || person.id}`}
                                className="flex min-w-0 flex-col items-center"
                              >
                                <AvatarWithStatus person={person} size="lg" />
                                <span className="mt-2 w-full truncate text-[13px] font-bold">
                                  {person.name || person.username}
                                </span>
                                <span className="mt-0.5 w-full truncate text-[11px] text-muted-foreground">
                                  {person.username
                                    ? `@${person.username}`
                                    : 'WizChat friend'}
                                </span>
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleMessage(friend)}
                                className="mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-primary/10 text-[11px] font-bold text-primary"
                              >
                                <MessageSquareText className="h-3.5 w-3.5" />
                                Message
                              </button>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* Suggestions */}
                  {!searchQuery && showSuggestions && (
                    <section className="space-y-2">
                      <SectionHeading
                        title="People you may know"
                        count={filteredSuggestions.length}
                        action={
                          <button
                            type="button"
                            onClick={() => setShowSuggestions(false)}
                            className="rounded-full px-2.5 py-2 text-[11px] font-bold text-muted-foreground hover:bg-muted"
                          >
                            Hide
                          </button>
                        }
                      />

                      {loading ? (
                        <div className={PANEL}>
                          <FriendsSkeleton />
                        </div>
                      ) : filteredSuggestions.length === 0 ? (
                        <div className={`${CARD} px-4 py-5 text-center`}>
                          <p className="text-[12px] font-medium text-muted-foreground">
                            No new suggestions right now.
                          </p>
                        </div>
                      ) : (
                        <div className={PANEL}>
                          {filteredSuggestions.slice(0, 8).map((person, index) => (
                            <SuggestionRow
                              key={person.id}
                              person={person}
                              index={index}
                              onAdd={handleAddFriend}
                              loading={actionLoading === person.id}
                            />
                          ))}
                        </div>
                      )}
                    </section>
                  )}

                  {!showSuggestions && (
                    <button
                      type="button"
                      onClick={() => setShowSuggestions(true)}
                      className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-muted/60 text-[12px] font-bold text-muted-foreground"
                    >
                      <UserPlus className="h-4 w-4" />
                      Show friend suggestions
                    </button>
                  )}
                </TabsContent>

                {/* ---------------- Incoming requests ---------------- */}
                <TabsContent value="pending" className="mt-0 space-y-4">
                  <section className="space-y-2">
                    <SectionHeading
                      title="Friend requests"
                      count={filteredRequests.length}
                    />

                    <p className="px-1 text-[12px] leading-5 text-muted-foreground">
                      People who want to connect with you on WizChat.
                    </p>

                    {loading ? (
                      <div className={PANEL}>
                        <FriendsSkeleton />
                      </div>
                    ) : filteredRequests.length === 0 ? (
                      <div className={PANEL}>
                        <EmptyState
                          icon={UserCheck}
                          title="You're all caught up"
                          description={
                            searchQuery
                              ? 'No requests match your search.'
                              : 'When someone sends you a friend request, it will appear here.'
                          }
                        />
                      </div>
                    ) : (
                      <div className={PANEL}>
                        {filteredRequests.map((friend, index) => (
                          <RequestRow
                            key={getFriendId(friend) || index}
                            friend={friend}
                            index={index}
                            type="incoming"
                            onAccept={handleAcceptRequest}
                            onDecline={handleDeclineRequest}
                            loading={actionLoading === getFriendId(friend)}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                </TabsContent>

                {/* ---------------- Sent requests ---------------- */}
                <TabsContent value="sent" className="mt-0 space-y-4">
                  <section className="space-y-2">
                    <SectionHeading
                      title="Sent requests"
                      count={filteredSent.length}
                    />

                    <p className="px-1 text-[12px] leading-5 text-muted-foreground">
                      Requests you've sent to other people.
                    </p>

                    {loading ? (
                      <div className={PANEL}>
                        <FriendsSkeleton />
                      </div>
                    ) : filteredSent.length === 0 ? (
                      <div className={PANEL}>
                        <EmptyState
                          icon={Clock}
                          title="No pending sent requests"
                          description={
                            searchQuery
                              ? 'No sent requests match your search.'
                              : 'Friend requests you send will appear here until they are accepted.'
                          }
                          action={
                            !searchQuery ? (
                              <Button
                                onClick={openAddFriends}
                                className="h-10 rounded-full px-5 text-xs font-bold"
                              >
                                <UserPlus className="mr-2 h-4 w-4" />
                                Find people
                              </Button>
                            ) : undefined
                          }
                        />
                      </div>
                    ) : (
                      <div className={PANEL}>
                        {filteredSent.map((friend, index) => (
                          <RequestRow
                            key={getFriendId(friend) || index}
                            friend={friend}
                            index={index}
                            type="sent"
                            onAccept={handleAcceptRequest}
                            onDecline={handleDeclineRequest}
                            loading={actionLoading === getFriendId(friend)}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                </TabsContent>
              </div>
            </Tabs>
          </div>
        </div>

        {/* ---------------- More options dialog ---------------- */}
        <ConfirmationDialog
          open={showMoreDialog}
          onOpenChange={setShowMoreDialog}
          title="Friend options"
          description={
            selectedFriend
              ? `Manage your connection with ${getFriendName(selectedFriend)}.`
              : 'Manage this friend.'
          }
          confirmText="Remove friend"
          cancelText="Close"
          onConfirm={() => startRemove(selectedFriend as Friend)}
          variant="destructive"
        >
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                if (selectedFriend) handleMessage(selectedFriend);
                setShowMoreDialog(false);
              }}
              className="flex h-12 w-full items-center gap-3 rounded-2xl bg-muted/60 px-4 text-left text-[13px] font-semibold"
            >
              <MessageSquareText className="h-5 w-5 text-primary" />
              Send message
            </button>
            <button
              type="button"
              onClick={handleCopyUsername}
              className="flex h-12 w-full items-center gap-3 rounded-2xl bg-muted/60 px-4 text-left text-[13px] font-semibold"
            >
              <Copy className="h-5 w-5 text-primary" />
              Copy username
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMoreDialog(false);
                setShowRemoveDialog(true);
              }}
              className="flex h-12 w-full items-center gap-3 rounded-2xl bg-destructive/10 px-4 text-left text-[13px] font-semibold text-destructive"
            >
              <UserMinus className="h-5 w-5" />
              Remove friend
            </button>
          </div>
        </ConfirmationDialog>

        {/* ---------------- Remove confirmation ---------------- */}
        <ConfirmationDialog
          open={showRemoveDialog}
          onOpenChange={setShowRemoveDialog}
          title="Remove friend?"
          description={
            selectedFriend
              ? `Are you sure you want to remove ${getFriendName(selectedFriend)} from your friends?`
              : 'Are you sure you want to remove this friend?'
          }
          confirmText={actionLoading ? 'Removing...' : 'Remove friend'}
          cancelText="Keep friend"
          onConfirm={handleRemoveFriend}
          variant="destructive"
        />

        {/* ---------------- Offline indicator ---------------- */}
        {!navigator.onLine && (
          <div className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border/50 bg-background/90 px-4 py-2.5 text-[11px] font-bold text-muted-foreground shadow-lg backdrop-blur-xl">
            <WifiOff className="h-4 w-4" />
            You're offline
          </div>
        )}
      </div>
    </Layout>
  );
};

export default Friends;
