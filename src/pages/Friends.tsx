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
  RefreshCw,
  MoreHorizontal,
  Copy,
  LayoutGrid,
  List,
  ArrowUpDown,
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

const isPersonOnline = (person: any) =>
  Boolean(person?.is_online || person?.isOnline || person?.online);

const getStatusLabel = (person: any) => {
  if (isPersonOnline(person)) return 'Online';
  return person?.username ? `@${person.username}` : 'On WizChat';
};

/* ------------------------------------------------------------------ */
/* Shared Snapchat-style native controls                              */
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
    className={`wiz-tap flex h-9 w-9 shrink-0 touch-manipulation items-center justify-center rounded-full bg-muted/80 text-foreground transition-transform duration-150 hover:bg-muted active:scale-90 disabled:opacity-40 ${className}`}
  >
    <Icon className="h-[18px] w-[18px]" />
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
      ? 'h-16 w-16'
      : size === 'sm'
        ? 'h-10 w-10'
        : 'h-12 w-12';

  const avatar = person?.avatar || person?.photoURL;
  const name = person?.name || person?.username || 'WizChat user';
  const online = isPersonOnline(person);

  return (
    <div
      className={`relative shrink-0 rounded-full ${
        online ? 'bg-primary p-[2px]' : 'bg-border/60 p-[1px]'
      }`}
    >
      <Avatar className={`${sizeClass} border-2 border-background`}>
        <AvatarImage src={avatar} />
        <AvatarFallback className="bg-muted font-extrabold text-foreground">
          {getInitials(name)}
        </AvatarFallback>
      </Avatar>
      {online && (
        <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-background bg-primary" />
      )}
    </div>
  );
};

const SnapStatusSquare = ({ online }: { online: boolean }) =>
  online ? (
    <span className="h-2.5 w-2.5 shrink-0 rounded-[2.5px] bg-primary" />
  ) : (
    <span className="h-2.5 w-2.5 shrink-0 rounded-[2.5px] border-[1.75px] border-muted-foreground/65" />
  );

const SectionHeading = ({
  title,
  count,
  action,
}: {
  title: string;
  count?: number;
  action?: React.ReactNode;
}) => (
  <div className="flex min-h-9 items-center justify-between gap-2 px-0.5">
    <div className="flex min-w-0 items-center gap-2">
      <h2 className="text-[12px] font-black uppercase tracking-wider text-muted-foreground">
        {title}
      </h2>
      {typeof count === 'number' && (
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-muted-foreground">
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
  <div className="flex min-h-[240px] flex-col items-center justify-center rounded-2xl border border-border/70 bg-card px-6 py-10 text-center">
    <div className="mb-3.5 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/12 text-primary">
      <Icon className="h-7 w-7" strokeWidth={2} />
    </div>
    <h3 className="text-[16px] font-extrabold tracking-tight text-foreground">
      {title}
    </h3>
    <p className="mt-1 max-w-[290px] text-[13px] leading-5 text-muted-foreground">
      {description}
    </p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

/* ------------------------------------------------------------------ */
/* Snapchat-style Friend Row                                           */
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
    const online = isPersonOnline(person);

    return (
      <article
        style={{ animationDelay: `${Math.min(index, 8) * 18}ms` }}
        className="wiz-rise flex select-none items-center justify-between gap-3 py-2.5 transition-colors duration-150 active:bg-muted/60"
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => onMessage(friend)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onMessage(friend);
            }
          }}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3"
        >
          <Link
            to={`/profile/${person.username || person.id}`}
            onClick={(e) => e.stopPropagation()}
            className="shrink-0"
          >
            <AvatarWithStatus person={person} />
          </Link>

          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[15.5px] font-extrabold leading-tight tracking-[-0.015em] text-foreground">
                {person.name || person.username || 'WizChat user'}
              </span>
              {isVerified(person) && (
                <VerifiedBadge className="h-4 w-4 shrink-0" />
              )}
            </div>

            <div className="mt-1 flex items-center gap-1.5">
              <SnapStatusSquare online={online} />
              <p
                className={`truncate text-[12.5px] ${
                  online
                    ? 'font-bold text-primary'
                    : 'font-medium text-muted-foreground'
                }`}
              >
                {online
                  ? 'Online now'
                  : person.username
                    ? `@${person.username}`
                    : getStatusLabel(person)}
              </p>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onMessage(friend)}
            className="wiz-tap flex h-9 w-9 items-center justify-center rounded-full bg-muted text-foreground transition-colors hover:bg-primary hover:text-primary-foreground active:scale-90"
            aria-label={`Message ${person.name || 'friend'}`}
          >
            <MessageSquareText className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => onMore(friend, person)}
            aria-label={`More options for ${person.name}`}
            className="wiz-tap flex h-9 w-9 shrink-0 touch-manipulation items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-90"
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
/* Snapchat-style Request Row                                          */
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
        style={{ animationDelay: `${Math.min(index, 8) * 18}ms` }}
        className="wiz-rise flex items-center justify-between gap-3 py-2.5"
      >
        <Link
          to={`/profile/${person.username || person.id}`}
          className="flex min-w-0 flex-1 items-center gap-3"
        >
          <AvatarWithStatus person={person} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[15px] font-extrabold text-foreground">
                {person.name || person.username || 'WizChat user'}
              </span>
              {isVerified(person) && (
                <VerifiedBadge className="h-4 w-4 shrink-0" />
              )}
            </div>
            <p className="mt-0.5 truncate text-[12px] font-medium text-muted-foreground">
              {type === 'incoming' ? 'Added you' : 'Request pending'}
            </p>
          </div>
        </Link>

        {type === 'incoming' ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => onAccept(friend)}
              className="wiz-tap flex h-8 items-center justify-center gap-1 rounded-full bg-primary px-3.5 text-[12px] font-extrabold text-primary-foreground transition-transform active:scale-95 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5 stroke-[2.6]" />
              Accept
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => onDecline(friend)}
              className="wiz-tap flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground transition-transform active:scale-95 disabled:opacity-50"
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
            className="wiz-tap flex h-8 items-center gap-1 rounded-full bg-muted px-3.5 text-[12px] font-bold text-muted-foreground transition-transform active:scale-95 disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
        )}
      </article>
    );
  }
);

RequestRow.displayName = 'RequestRow';

/* ------------------------------------------------------------------ */
/* Snapchat-style Quick Add Row                                        */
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
      style={{ animationDelay: `${Math.min(index, 8) * 18}ms` }}
      className="wiz-rise flex items-center justify-between gap-3 py-2.5"
    >
      <Link
        to={`/profile/${person.username || person.id}`}
        className="flex min-w-0 flex-1 items-center gap-3"
      >
        <AvatarWithStatus person={person} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-extrabold text-foreground">
              {person.name || person.username || 'WizChat user'}
            </span>
            {isVerified(person) && (
              <VerifiedBadge className="h-4 w-4 shrink-0" />
            )}
          </div>
          <p className="mt-0.5 truncate text-[12px] font-medium text-muted-foreground">
            {person.username ? `@${person.username}` : 'Quick Add'}
          </p>
        </div>
      </Link>

      <button
        type="button"
        disabled={loading}
        onClick={() => onAdd(person)}
        className="wiz-tap flex h-8 shrink-0 items-center gap-1 rounded-full bg-primary px-3.5 text-[12px] font-extrabold text-primary-foreground transition-transform active:scale-95 disabled:opacity-50"
      >
        <UserPlus className="h-3.5 w-3.5 stroke-[2.4]" />
        + Add
      </button>
    </article>
  )
);

SuggestionRow.displayName = 'SuggestionRow';

/* ------------------------------------------------------------------ */
/* Loading skeleton                                                    */
/* ------------------------------------------------------------------ */

const FriendsSkeleton = () => (
  <div className="divide-y divide-border/50 rounded-2xl border border-border/70 bg-card px-4">
    {[1, 2, 3, 4, 5].map((item) => (
      <div key={item} className="flex items-center gap-3 py-3">
        <Skeleton className="h-12 w-12 rounded-full" />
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
/* Main Friends page (functions preserved untouched)                   */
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
      <div className="min-h-[100dvh] w-full bg-background text-foreground">
        <style>{`
          @keyframes wiz-rise {
            from { opacity: 0; transform: translateY(6px); }
            to { opacity: 1; transform: translateY(0); }
          }
          .wiz-rise { animation: wiz-rise .2s cubic-bezier(0.22, 1, 0.36, 1) both; }
          .wiz-tap { -webkit-tap-highlight-color: transparent; }
          .wiz-scroll { scrollbar-width: none; }
          .wiz-scroll::-webkit-scrollbar { display: none; }
          @media (prefers-reduced-motion: reduce) {
            .wiz-rise { animation: none !important; }
          }
        `}</style>

        <Tabs
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as FriendsTab)}
          className="flex min-h-[100dvh] w-full flex-col"
        >
          {/* ---------------- Snapchat-style sticky header ---------------- */}
          <header
            className="sticky top-0 z-30 w-full border-b border-border/70 bg-background/88 backdrop-blur-xl"
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
          >
            <div className="w-full px-4 pb-2.5 pt-2.5 sm:px-6 lg:px-8">
              <div className="flex h-10 select-none items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <h1 className="truncate text-[22px] font-black tracking-[-0.03em] text-foreground sm:text-[25px]">
                    Friends
                  </h1>
                  {currentTabCount > 0 && (
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums text-muted-foreground">
                      {currentTabCount}
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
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
                    className="wiz-tap flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-[12px] font-extrabold text-primary-foreground transition-transform active:scale-95"
                  >
                    <UserPlus className="h-4 w-4 stroke-[2.4]" />
                    <span>Add Friends</span>
                  </button>
                </div>
              </div>

              {/* Pill search bar */}
              <div className="relative mt-2">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={searchRef}
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search Friends"
                  className="h-10 rounded-full border-transparent bg-muted/90 pl-10 pr-10 text-[14px] font-semibold shadow-none placeholder:text-muted-foreground focus-visible:border-border focus-visible:ring-2 focus-visible:ring-ring"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-background text-foreground"
                  >
                    <X className="h-3.5 w-3.5 stroke-[2.5]" />
                  </button>
                )}
              </div>

              {/* Compact Snapchat-style sub-filter tabs */}
              <TabsList className="mt-2.5 grid h-9 w-full grid-cols-3 gap-1 rounded-full bg-muted/85 p-1">
                <TabsTrigger
                  value="friends"
                  className="h-full rounded-full text-[12px] font-extrabold data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs"
                >
                  Friends
                  <span className="ml-1 text-[10px] opacity-75">
                    {friends.length}
                  </span>
                </TabsTrigger>
                <TabsTrigger
                  value="pending"
                  className="h-full rounded-full text-[12px] font-extrabold data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs"
                >
                  Added Me
                  {pendingCount > 0 && (
                    <span className="ml-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-black text-primary-foreground">
                      {pendingCount > 99 ? '99+' : pendingCount}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger
                  value="sent"
                  className="h-full rounded-full text-[12px] font-extrabold data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs"
                >
                  Sent
                  <span className="ml-1 text-[10px] opacity-75">
                    {sentRequests.length}
                  </span>
                </TabsTrigger>
              </TabsList>
            </div>
          </header>

          {/* ---------------- Full-bleed smooth-scrolling body ---------------- */}
          <main
            style={{
              WebkitOverflowScrolling: 'touch',
              overscrollBehaviorY: 'contain',
              paddingBottom:
                'calc(5.75rem + env(safe-area-inset-bottom, 0px))',
            }}
            className="wiz-scroll w-full flex-1 overflow-y-auto px-4 pt-3 sm:px-6 lg:px-8"
          >
            {/* ---------------- Friends tab ---------------- */}
            <TabsContent value="friends" className="mt-0 space-y-6">
              {/* Incoming requests banner if present */}
              {!searchQuery && pendingCount > 0 && (
                <section className="space-y-2">
                  <SectionHeading
                    title="Added Me"
                    count={pendingCount}
                    action={
                      <button
                        type="button"
                        onClick={() => setActiveTab('pending')}
                        className="text-[11px] font-extrabold text-primary hover:opacity-80"
                      >
                        See All
                      </button>
                    }
                  />
                  <div className="divide-y divide-border/50 rounded-2xl border border-border/70 bg-card px-3.5">
                    {filteredRequests.slice(0, 2).map((friend, index) => (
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
                </section>
              )}

              {/* My Friends list */}
              <section className="space-y-1.5">
                <SectionHeading
                  title="My Friends"
                  count={filteredFriends.length}
                  action={
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setShowSortMenu((previous) => !previous)
                        }
                        className="wiz-tap flex h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold text-muted-foreground hover:bg-muted"
                      >
                        <ArrowUpDown className="h-3.5 w-3.5" />
                        {sortLabels[sortBy]}
                      </button>
                      <div className="flex h-8 items-center rounded-full bg-muted p-0.5">
                        <button
                          type="button"
                          onClick={() => setViewMode('list')}
                          aria-label="List view"
                          className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                            viewMode === 'list'
                              ? 'bg-background text-foreground shadow-2xs'
                              : 'text-muted-foreground'
                          }`}
                        >
                          <List className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewMode('grid')}
                          aria-label="Grid view"
                          className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                            viewMode === 'grid'
                              ? 'bg-background text-foreground shadow-2xs'
                              : 'text-muted-foreground'
                          }`}
                        >
                          <LayoutGrid className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  }
                />

                {showSortMenu && (
                  <div className="flex flex-wrap gap-1.5 rounded-2xl border border-border/70 bg-card p-2">
                    {(Object.keys(sortLabels) as SortKey[]).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setSortBy(key);
                          setShowSortMenu(false);
                        }}
                        className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors ${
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
                  <FriendsSkeleton />
                ) : filteredFriends.length === 0 ? (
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
                        : 'Add people from Quick Add below to start chatting.'
                    }
                    action={
                      !searchQuery ? (
                        <Button
                          onClick={openAddFriends}
                          className="h-9 rounded-full px-5 text-xs font-extrabold"
                        >
                          <UserPlus className="mr-1.5 h-4 w-4" />
                          Find friends
                        </Button>
                      ) : undefined
                    }
                  />
                ) : viewMode === 'list' ? (
                  <div className="divide-y divide-border/50">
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
                  <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                    {filteredFriends.map((friend, index) => {
                      const person = getFriendUser(friend);
                      if (!person) return null;

                      return (
                        <article
                          key={getFriendId(friend) || index}
                          className="flex min-w-0 flex-col items-center rounded-2xl border border-border/70 bg-card px-3 py-4 text-center"
                        >
                          <Link
                            to={`/profile/${person.username || person.id}`}
                            className="flex min-w-0 flex-col items-center"
                          >
                            <AvatarWithStatus person={person} size="lg" />
                            <span className="mt-2.5 w-full truncate text-[13.5px] font-extrabold text-foreground">
                              {person.name || person.username}
                            </span>
                            <span className="mt-0.5 w-full truncate text-[11px] font-medium text-muted-foreground">
                              {person.username
                                ? `@${person.username}`
                                : 'WizChat friend'}
                            </span>
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleMessage(friend)}
                            className="mt-3 flex h-8 w-full items-center justify-center gap-1.5 rounded-full bg-muted text-[11px] font-extrabold text-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
                          >
                            <MessageSquareText className="h-3.5 w-3.5" />
                            Chat
                          </button>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Snapchat-style Quick Add section */}
              {!searchQuery && showSuggestions && (
                <section className="space-y-2.5 pt-1">
                  <SectionHeading
                    title="Quick Add"
                    count={filteredSuggestions.length}
                    action={
                      <button
                        type="button"
                        onClick={() => setShowSuggestions(false)}
                        className="rounded-full px-2 py-1 text-[11px] font-bold text-muted-foreground hover:bg-muted"
                      >
                        Hide
                      </button>
                    }
                  />

                  {loading ? (
                    <FriendsSkeleton />
                  ) : filteredSuggestions.length === 0 ? (
                    <div className="rounded-2xl border border-border/70 bg-card px-4 py-5 text-center">
                      <p className="text-[12px] font-semibold text-muted-foreground">
                        No new suggestions right now.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Horizontal Quick Add strip */}
                      <div className="wiz-scroll -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
                        {filteredSuggestions.slice(0, 10).map((person) => (
                          <div
                            key={person.id}
                            className="flex w-32 shrink-0 flex-col items-center rounded-2xl border border-border/70 bg-card p-3 text-center sm:w-36"
                          >
                            <Link
                              to={`/profile/${person.username || person.id}`}
                              className="flex w-full flex-col items-center"
                            >
                              <AvatarWithStatus person={person} size="lg" />
                              <span className="mt-2 w-full truncate text-[12.5px] font-extrabold text-foreground">
                                {person.name || person.username || 'WizChat user'}
                              </span>
                              <span className="mt-0.5 w-full truncate text-[11px] text-muted-foreground">
                                {person.username
                                  ? `@${person.username}`
                                  : 'Quick Add'}
                              </span>
                            </Link>
                            <button
                              type="button"
                              disabled={actionLoading === person.id}
                              onClick={() => handleAddFriend(person)}
                              className="wiz-tap mt-2.5 flex h-7 items-center gap-1 rounded-full bg-primary px-3 text-[11px] font-extrabold text-primary-foreground transition-transform active:scale-95 disabled:opacity-50"
                            >
                              <UserPlus className="h-3 w-3 stroke-[2.5]" />
                              + Add
                            </button>
                          </div>
                        ))}
                      </div>

                      {/* Full-bleed Quick Add rows */}
                      <div className="divide-y divide-border/50">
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
                    </>
                  )}
                </section>
              )}

              {!showSuggestions && (
                <button
                  type="button"
                  onClick={() => setShowSuggestions(true)}
                  className="flex h-9 w-full items-center justify-center gap-2 rounded-full bg-muted text-[12px] font-bold text-muted-foreground"
                >
                  <UserPlus className="h-4 w-4" />
                  Show Quick Add
                </button>
              )}
            </TabsContent>

            {/* ---------------- Incoming requests tab ---------------- */}
            <TabsContent value="pending" className="mt-0 space-y-2">
              <SectionHeading
                title="Added Me"
                count={filteredRequests.length}
              />

              {loading ? (
                <FriendsSkeleton />
              ) : filteredRequests.length === 0 ? (
                <EmptyState
                  icon={UserCheck}
                  title="You're all caught up"
                  description={
                    searchQuery
                      ? 'No requests match your search.'
                      : 'When someone adds you, their request will show up here.'
                  }
                />
              ) : (
                <div className="divide-y divide-border/50 rounded-2xl border border-border/70 bg-card px-3.5">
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
            </TabsContent>

            {/* ---------------- Sent requests tab ---------------- */}
            <TabsContent value="sent" className="mt-0 space-y-2">
              <SectionHeading
                title="Sent Requests"
                count={filteredSent.length}
              />

              {loading ? (
                <FriendsSkeleton />
              ) : filteredSent.length === 0 ? (
                <EmptyState
                  icon={Clock}
                  title="No pending sent requests"
                  description={
                    searchQuery
                      ? 'No sent requests match your search.'
                      : 'Requests you send will appear here until accepted.'
                  }
                  action={
                    !searchQuery ? (
                      <Button
                        onClick={openAddFriends}
                        className="h-9 rounded-full px-5 text-xs font-extrabold"
                      >
                        <UserPlus className="mr-1.5 h-4 w-4" />
                        Find people
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <div className="divide-y divide-border/50 rounded-2xl border border-border/70 bg-card px-3.5">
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
            </TabsContent>
          </main>
        </Tabs>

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
              className="flex h-11 w-full items-center gap-3 rounded-xl bg-muted px-4 text-left text-[13px] font-bold text-foreground"
            >
              <MessageSquareText className="h-4 w-4 text-primary" />
              Send message
            </button>
            <button
              type="button"
              onClick={handleCopyUsername}
              className="flex h-11 w-full items-center gap-3 rounded-xl bg-muted px-4 text-left text-[13px] font-bold text-foreground"
            >
              <Copy className="h-4 w-4 text-primary" />
              Copy username
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMoreDialog(false);
                setShowRemoveDialog(true);
              }}
              className="flex h-11 w-full items-center gap-3 rounded-xl bg-destructive/10 px-4 text-left text-[13px] font-bold text-destructive"
            >
              <UserMinus className="h-4 w-4" />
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
          <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-popover px-4 py-2 text-[11px] font-extrabold text-popover-foreground shadow-lg">
            <WifiOff className="h-4 w-4" />
            You're offline
          </div>
        )}
      </div>
    </Layout>
  );
};

export default Friends;
