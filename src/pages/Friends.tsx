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
/*           source of scroll jank).                                   */
/* GLASS   = real frosted blur, reserved for the few large chrome      */
/*           surfaces (bar, sidebar, sheet) where it reads as glass.   */
/* All shadows are grey/primary tinted — no black anywhere.            */
/* ------------------------------------------------------------------ */

const SURFACE = 'border border-border/40 bg-card/70';
const GLASS = 'border border-border/40 bg-card/55 backdrop-blur-xl';
const GLASS_STRONG =
  'border border-border/40 bg-background/60 backdrop-blur-2xl';

const PANEL = `overflow-hidden rounded-[26px] ${SURFACE} shadow-sm shadow-muted-foreground/[0.06]`;
const CARD = `rounded-[26px] ${SURFACE} shadow-sm shadow-muted-foreground/[0.06]`;

type FriendsTab = 'friends' | 'pending' | 'sent';
type SortKey = 'recent' | 'name' | 'following';
type ViewMode = 'list' | 'grid';

const TAB_ORDER: FriendsTab[] = ['friends', 'pending', 'sent'];

const TAB_META: {
  key: FriendsTab;
  label: string;
  short: string;
  icon: ElementType;
}[] = [
  { key: 'friends', label: 'Friends', short: 'Friends', icon: Users },
  { key: 'pending', label: 'Requests', short: 'Requests', icon: Clock },
  { key: 'sent', label: 'Sent', short: 'Sent', icon: UserPlus },
];

const readPref = <T extends string>(key: string, fallback: T): T => {
  try {
    return (localStorage.getItem(key) as T) || fallback;
  } catch {
    return fallback;
  }
};

const writePref = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};

const tick = () => {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(6);
    }
  } catch {}
};

/* ---------------- Small pieces (module scope = no remounts) ---------------- */

const PersonAvatar = memo(function PersonAvatar({
  person,
  size = 'md',
  stacked = false,
}: {
  person: User;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  stacked?: boolean;
}) {
  const dim =
    size === 'lg'
      ? 'h-[60px] w-[60px]'
      : size === 'md'
        ? 'h-[50px] w-[50px]'
        : size === 'sm'
          ? 'h-11 w-11'
          : 'h-9 w-9';

  return (
    <Avatar
      className={`shrink-0 ${dim} ${
        stacked ? 'ring-2 ring-background' : 'ring-1 ring-border/40'
      }`}
    >
      <AvatarImage src={person.avatar} />
      <AvatarFallback className="bg-primary/10 text-[13px] font-bold text-primary">
        {person.name?.charAt(0)?.toUpperCase() || '?'}
      </AvatarFallback>
    </Avatar>
  );
});

const NameLine = ({ person, large }: { person: User; large?: boolean }) => (
  <h3
    className={`flex items-center font-semibold leading-tight text-muted-foreground ${
      large ? 'text-[16px]' : 'text-[15.5px]'
    }`}
  >
    <span className="truncate">{person.name}</span>
    {(person as any)?.is_verified && (
      <VerifiedBadge size={14} className="ml-1 shrink-0" />
    )}
  </h3>
);

const FollowingChip = () => (
  <span className="flex h-6 shrink-0 items-center gap-1 rounded-full border border-primary/15 bg-primary/10 px-2 text-[10.5px] font-bold text-primary">
    <UserCheck className="h-3 w-3" />
    Following
  </span>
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
    className={`wiz-rise flex min-h-[280px] flex-col items-center justify-center rounded-[26px] px-6 py-14 text-center ${SURFACE}`}
  >
    <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-primary/15 bg-primary/10">
      <Icon className="h-7 w-7 text-primary" strokeWidth={1.8} />
    </div>
    <h3 className="text-[17px] font-extrabold tracking-tight text-muted-foreground">
      {title}
    </h3>
    <p className="mt-1.5 max-w-[18rem] text-[13.5px] leading-relaxed text-muted-foreground/70">
      {description}
    </p>
  </div>
);

const ListSkeleton = ({ rows = 5 }: { rows?: number }) => (
  <div className={PANEL}>
    {Array.from({ length: rows }).map((_, index) => (
      <div
        key={index}
        className="wiz-rise flex items-center gap-3 border-b border-border/25 px-4 py-3.5 last:border-b-0"
        style={{ animationDelay: `${index * 45}ms` }}
      >
        <Skeleton className="h-[50px] w-[50px] shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-3.5 w-2/5 rounded-full" />
          <Skeleton className="h-3 w-1/4 rounded-full" />
        </div>
        <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
        <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
      </div>
    ))}
  </div>
);

const GridSkeleton = () => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
    {Array.from({ length: 8 }).map((_, index) => (
      <div
        key={index}
        className={`wiz-rise p-4 ${CARD}`}
        style={{ animationDelay: `${index * 40}ms` }}
      >
        <Skeleton className="h-[60px] w-[60px] rounded-full" />
        <Skeleton className="mt-3 h-3.5 w-2/3 rounded-full" />
        <Skeleton className="mt-2 h-3 w-1/3 rounded-full" />
        <Skeleton className="mt-4 h-10 w-full rounded-full" />
      </div>
    ))}
  </div>
);

const SortSelect = ({
  value,
  onChange,
  full,
}: {
  value: SortKey;
  onChange: (value: SortKey) => void;
  full?: boolean;
}) => (
  <div
    className={`relative flex h-9 shrink-0 items-center rounded-full ${SURFACE} ${
      full ? 'w-full' : ''
    }`}
  >
    <ArrowUpDown className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted-foreground/70" />
    <select
      value={value}
      onChange={(event) => onChange(event.target.value as SortKey)}
      aria-label="Sort friends"
      className="h-full w-full appearance-none rounded-full bg-transparent pl-8 pr-8 text-[12.5px] font-bold text-muted-foreground outline-none [&>option]:bg-card [&>option]:text-muted-foreground"
    >
      <option value="recent">Recent</option>
      <option value="name">A–Z</option>
      <option value="following">Following</option>
    </select>
    <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-muted-foreground/70" />
  </div>
);

const ViewToggle = ({
  value,
  onChange,
  full,
}: {
  value: ViewMode;
  onChange: (value: ViewMode) => void;
  full?: boolean;
}) => (
  <div
    className={`relative flex h-9 shrink-0 items-center rounded-full p-1 ${SURFACE} ${
      full ? 'w-full' : 'w-[86px]'
    }`}
  >
    <span
      aria-hidden
      className="wiz-pill absolute bottom-1 left-1 top-1 rounded-full bg-primary shadow-sm shadow-primary/30"
      style={{
        width: 'calc((100% - 8px) / 2)',
        transform: `translate3d(${value === 'grid' ? 100 : 0}%, 0, 0)`,
      }}
    />
    {(['list', 'grid'] as ViewMode[]).map((mode) => {
      const active = value === mode;
      const Icon = mode === 'list' ? List : LayoutGrid;
      return (
        <button
          key={mode}
          type="button"
          onClick={() => {
            tick();
            onChange(mode);
          }}
          aria-label={mode === 'list' ? 'List view' : 'Grid view'}
          aria-pressed={active}
          className={`relative z-10 flex h-full flex-1 touch-manipulation items-center justify-center rounded-full transition-colors duration-200 ${
            active ? 'text-primary-foreground' : 'text-muted-foreground/70'
          }`}
        >
          <Icon className="h-4 w-4" />
        </button>
      );
    })}
  </div>
);

const FollowingFilter = ({
  active,
  onToggle,
  full,
}: {
  active: boolean;
  onToggle: () => void;
  full?: boolean;
}) => (
  <button
    type="button"
    onClick={() => {
      tick();
      onToggle();
    }}
    aria-pressed={active}
    className={`wiz-tap flex h-9 shrink-0 touch-manipulation items-center justify-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-bold transition-colors duration-200 ${
      full ? 'w-full' : ''
    } ${
      active
        ? 'border border-primary bg-primary text-primary-foreground shadow-sm shadow-primary/30'
        : `${SURFACE} text-muted-foreground`
    }`}
  >
    <UserCheck className="h-3.5 w-3.5" />
    Following
  </button>
);

const SectionLabel = ({ title, count }: { title: string; count?: number }) => (
  <div className="mb-2 flex select-none items-center gap-2 px-1.5">
    <h2 className="text-[12.5px] font-bold uppercase tracking-[0.07em] text-muted-foreground/70">
      {title}
    </h2>
    {typeof count === 'number' && (
      <span className="text-[12.5px] font-bold tabular-nums text-muted-foreground/50">
        {count}
      </span>
    )}
  </div>
);

/* ---------------- Row / card primitives ---------------- */

const MessageButton = memo(function MessageButton({
  person,
  busy,
  full,
  onOpenChat,
}: {
  person: User;
  busy: boolean;
  full?: boolean;
  onOpenChat: (person: User) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpenChat(person)}
      disabled={busy}
      aria-label={`Message ${person.name}`}
      className={`wiz-tap flex h-10 touch-manipulation items-center justify-center gap-2 rounded-full bg-primary text-[13px] font-bold text-primary-foreground shadow-sm shadow-primary/25 disabled:opacity-60 ${
        full ? 'w-full' : 'w-10'
      }`}
    >
      {busy ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/40 border-t-primary-foreground" />
      ) : (
        <>
          <MessageSquareText className="h-[18px] w-[18px]" />
          {full && <span>Message</span>}
        </>
      )}
    </button>
  );
});

const MoreButton = memo(function MoreButton({
  friend,
  person,
  onMore,
}: {
  friend: Friend;
  person: User;
  onMore: (friend: Friend, person: User) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onMore(friend, person)}
      aria-label={`More options for ${person.name}`}
      className={`wiz-tap flex h-10 w-10 shrink-0 touch-manipulation items-center justify-center rounded-full text-muted-foreground/70 ${SURFACE}`}
    >
      <MoreHorizontal className="h-[18px] w-[18px]" />
    </button>
  );
});

type RowProps = {
  friend: Friend;
  person: User;
  index: number;
  isFollowing: boolean;
  busy: boolean;
  onOpenChat: (person: User) => void;
  onMore: (friend: Friend, person: User) => void;
};

const FriendRow = memo(function FriendRow({
  friend,
  person,
  index,
  isFollowing,
  busy,
  onOpenChat,
  onMore,
}: RowProps) {
  return (
    <article
      style={{ animationDelay: `${Math.min(index, 8) * 20}ms` }}
      className="wiz-rise flex select-none items-center gap-3 border-b border-border/25 px-4 py-3 transition-colors duration-150 last:border-b-0 active:bg-muted/40"
    >
      <Link
        to={`/profile/${person.username}`}
        className="wiz-tap shrink-0 active:opacity-60"
        aria-label={`View ${person.name}'s profile`}
      >
        <PersonAvatar person={person} />
      </Link>

      <Link
        to={`/profile/${person.username}`}
        className="wiz-tap min-w-0 flex-1 active:opacity-60"
      >
        <NameLine person={person} />
        <p className="mt-0.5 truncate text-[13px] text-muted-foreground/70">
          @{person.username}
        </p>
      </Link>

      <div className="hidden sm:block">{isFollowing && <FollowingChip />}</div>

      <div className="flex shrink-0 items-center gap-1.5">
        <MessageButton person={person} busy={busy} onOpenChat={onOpenChat} />
        <MoreButton friend={friend} person={person} onMore={onMore} />
      </div>
    </article>
  );
});

const FriendCard = memo(function FriendCard({
  friend,
  person,
  index,
  isFollowing,
  busy,
  onOpenChat,
  onMore,
}: RowProps) {
  return (
    <article
      style={{ animationDelay: `${Math.min(index, 8) * 22}ms` }}
      className={`wiz-rise relative flex select-none flex-col p-4 ${CARD}`}
    >
      <div className="flex items-start justify-between gap-2">
        <Link
          to={`/profile/${person.username}`}
          className="wiz-tap active:opacity-60"
          aria-label={`View ${person.name}'s profile`}
        >
          <PersonAvatar person={person} size="lg" />
        </Link>
        <MoreButton friend={friend} person={person} onMore={onMore} />
      </div>

      <Link
        to={`/profile/${person.username}`}
        className="wiz-tap mt-3 block active:opacity-60"
      >
        <NameLine person={person} large />
        <p className="mt-0.5 truncate text-[13px] text-muted-foreground/70">
          @{person.username}
        </p>
      </Link>

      <div className="mt-2.5 h-6">
        {isFollowing ? (
          <FollowingChip />
        ) : (
          <span className="flex h-6 w-fit items-center gap-1 rounded-full border border-border/40 bg-muted/70 px-2 text-[10.5px] font-bold text-muted-foreground/70">
            <Users className="h-3 w-3" />
            Friend
          </span>
        )}
      </div>

      <div className="mt-3.5">
        <MessageButton person={person} busy={busy} full onOpenChat={onOpenChat} />
      </div>
    </article>
  );
});

/* ---------------- Page ---------------- */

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

  const { cachedData: tabCachedFriends, cacheData: cacheTabFriends } = useTabCache({
    tabId: 'friends-tab',
    enabled: true,
    ttl: 30 * 60 * 1000,
    onStatusChange: (status) => {
      console.debug(`[Friends] Cache status: ${status}`);
    },
  });

  const { cachedData: cachedFriends, setCache: setCachedFriends } = useCache<Friend[]>({
    key: 'friends-list',
    ttl: 365 * 24 * 60 * 60 * 1000,
  });

  const initialFriends = tabCachedFriends || cachedFriends || localStorageFriends;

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
  const [sheet, setSheet] = useState<{ friend: Friend; person: User } | null>(null);

  const [sort, setSort] = useState<SortKey>(() =>
    readPref<SortKey>('wizchat_friends_sort', 'recent')
  );
  const [view, setView] = useState<ViewMode>(() =>
    readPref<ViewMode>('wizchat_friends_view', 'list')
  );
  const [followingOnly, setFollowingOnly] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wizchat_friends_following_only') === '1';
    } catch {
      return false;
    }
  });

  const hasLoadedRef = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const letterRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const condensedRef = useRef(false);
  const openingRef = useRef(false);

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
            localStorage.setItem('wizchat_follow_states', JSON.stringify(states));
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

  // Page-scoped scrollbar tint: added on mount, removed on unmount so no
  // other page inherits it.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('wiz-friends-root');
    return () => root.classList.remove('wiz-friends-root');
  }, []);

  // rAF-throttled, threshold-guarded scroll reader. Ignores horizontal rails
  // and never sets state unless the condensed flag actually flips.
  useEffect(() => {
    let frame = 0;
    let lastTop = -1;

    const measure = (target: EventTarget | null) => {
      frame = 0;
      let top = 0;

      if (target instanceof HTMLElement) {
        if (target.dataset.wizRail === 'x') return;
        if (target.scrollHeight <= target.clientHeight + 4) return;
        top = target.scrollTop;
      } else {
        top = window.scrollY || document.documentElement.scrollTop || 0;
      }

      if (top === lastTop) return;
      lastTop = top;

      const next = top > 18;
      if (next !== condensedRef.current) {
        condensedRef.current = next;
        setCondensed(next);
      }
    };

    const onScroll = (event: Event) => {
      if (frame) return;
      const target = event.target;
      frame = requestAnimationFrame(() => measure(target));
    };

    document.addEventListener('scroll', onScroll, { passive: true, capture: true });

    return () => {
      document.removeEventListener('scroll', onScroll, true);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (!sheet) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSheet(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', handleKey);
    };
  }, [sheet]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (event.key === '/' && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === 'Escape' && typing && searchTerm) {
        setSearchTerm('');
        setSearchResults([]);
        searchRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [searchTerm]);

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
      toast({ title: 'Success', description: 'Friend request sent!' });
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
      toast({ title: 'Success', description: 'Friend request accepted!' });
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

  const handleFollowToggle = async (userId: string, currentlyFollowing: boolean) => {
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
          localStorage.setItem('wizchat_follow_states', JSON.stringify(reverted));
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

  const handleRemoveFriend = async (friendId: string, friendUser: User) => {
    try {
      await dataService.unfriend(friendId);

      const hiddenUsers = JSON.parse(
        localStorage.getItem('hidden-chat-users') || '[]'
      );

      if (!hiddenUsers.includes(friendUser.id)) {
        hiddenUsers.push(friendUser.id);
        localStorage.setItem('hidden-chat-users', JSON.stringify(hiddenUsers));
      }

      if (followingStates[friendUser.id]) {
        try {
          await ProfileService.unfollowUser(friendUser.id);
        } catch {}

        setFollowingStates((previous) => {
          const updated = { ...previous, [friendUser.id]: false };
          try {
            localStorage.setItem('wizchat_follow_states', JSON.stringify(updated));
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

  // Stable identity so memoised rows never re-render on unrelated updates.
  const openChat = useCallback(
    async (friendUser: User) => {
      if (!user?.id || openingRef.current) return;
      openingRef.current = true;
      setOpeningChatId(friendUser.id);

      try {
        const { data: chatId, error } = await supabase.rpc(
          'get_or_create_direct_chat',
          { p_other_user_id: friendUser.id }
        );
        if (error) throw error;

        navigate('/chat');

        setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent('openChatWithUser', {
              detail: { userId: friendUser.id, chatId },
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
        openingRef.current = false;
        setOpeningChatId(null);
      }
    },
    [user?.id, navigate, toast]
  );

  const handleMore = useCallback((friend: Friend, person: User) => {
    tick();
    setSheet({ friend, person });
  }, []);

  const copyUsername = async (person: User) => {
    try {
      await navigator.clipboard.writeText(`@${person.username}`);
      toast({
        title: 'Copied',
        description: `@${person.username} is on your clipboard.`,
      });
    } catch {
      toast({
        title: 'Copy failed',
        description: 'Your browser blocked clipboard access.',
        variant: 'destructive',
      });
    }
  };

  const getFriendUser = useCallback(
    (friend: Friend) =>
      friend.requester.id === user?.id ? friend.addressee : friend.requester,
    [user?.id]
  );

  const acceptedFriends = useMemo(
    () => friends.filter((friend) => friend.status === 'accepted'),
    [friends]
  );

  const pendingRequests = useMemo(
    () =>
      friends.filter(
        (friend) => friend.status === 'pending' && friend.addressee.id === user?.id
      ),
    [friends, user?.id]
  );

  const sentRequests = useMemo(
    () =>
      friends.filter(
        (friend) => friend.status === 'pending' && friend.requester.id === user?.id
      ),
    [friends, user?.id]
  );

  const visibleFriends = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();

    let list = acceptedFriends.filter((friend) => {
      const person = getFriendUser(friend);
      if (followingOnly && !followingStates[person.id]) return false;
      if (!term) return true;
      return (
        (person.name || '').toLowerCase().includes(term) ||
        (person.username || '').toLowerCase().includes(term)
      );
    });

    if (sort === 'name') {
      list = [...list].sort((a, b) =>
        (getFriendUser(a).name || '').localeCompare(getFriendUser(b).name || '')
      );
    } else if (sort === 'following') {
      list = [...list].sort(
        (a, b) =>
          Number(Boolean(followingStates[getFriendUser(b).id])) -
          Number(Boolean(followingStates[getFriendUser(a).id]))
      );
    }

    return list;
  }, [acceptedFriends, searchTerm, followingOnly, sort, followingStates, getFriendUser]);

  const letterGroups = useMemo(() => {
    if (sort !== 'name') return null;
    const map = new Map<string, Friend[]>();
    visibleFriends.forEach((friend) => {
      const raw = (getFriendUser(friend).name || '#').charAt(0).toUpperCase();
      const key = /[A-Z]/.test(raw) ? raw : '#';
      const bucket = map.get(key);
      if (bucket) bucket.push(friend);
      else map.set(key, [friend]);
    });
    return Array.from(map.entries()).sort(([a], [b]) =>
      a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)
    );
  }, [visibleFriends, sort, getFriendUser]);

  const counts: Record<FriendsTab, number> = {
    friends: acceptedFriends.length,
    pending: pendingRequests.length,
    sent: sentRequests.length,
  };

  const activeIndex = Math.max(0, TAB_ORDER.indexOf(activeTab));
  const isSearching = Boolean(searchTerm.trim());
  const circlePreview = acceptedFriends.slice(0, 5).map(getFriendUser);
  const sheetFollowing = sheet ? Boolean(followingStates[sheet.person.id]) : false;
  const showRail = Boolean(letterGroups && letterGroups.length > 3 && view === 'list');

  const changeSort = (value: SortKey) => {
    setSort(value);
    writePref('wizchat_friends_sort', value);
  };

  const changeView = (value: ViewMode) => {
    setView(value);
    writePref('wizchat_friends_view', value);
  };

  const toggleFollowingOnly = () => {
    setFollowingOnly((previous) => {
      const next = !previous;
      writePref('wizchat_friends_following_only', next ? '1' : '0');
      return next;
    });
  };

  const switchTab = (tab: FriendsTab) => {
    tick();
    setActiveTab(tab);
  };

  const jumpToLetter = (letter: string) => {
    tick();
    letterRefs.current[letter]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const panelClass = (tab: FriendsTab, extra = '') =>
    `wiz-panel mt-0 w-full ${extra} ${activeTab === tab ? 'block' : 'hidden'}`;

  return (
    <Layout>
      <style>{`
        @keyframes wizRise { from { opacity:0; transform: translate3d(0,6px,0);} to {opacity:1; transform:none;} }
        @keyframes wizPanelIn { from { opacity:0; transform: translate3d(0,4px,0);} to {opacity:1; transform:none;} }
        @keyframes wizSheetUp { from { transform: translate3d(0,102%,0);} to { transform: translate3d(0,0,0);} }
        @keyframes wizVeil { from {opacity:0;} to {opacity:1;} }
        @keyframes wizDrift {
          0%,100% { transform: translate3d(0,0,0); }
          50% { transform: translate3d(2.5%, -3%, 0); }
        }
        .wiz-rise { animation: wizRise .26s cubic-bezier(.22,1,.36,1) backwards; }
        .wiz-panel[data-state='active'] { animation: wizPanelIn .2s cubic-bezier(.22,1,.36,1); }
        .wiz-sheet { animation: wizSheetUp .34s cubic-bezier(.22,1,.36,1); will-change: transform; }
        .wiz-veil { animation: wizVeil .2s ease-out; }
        .wiz-drift { animation: wizDrift 26s ease-in-out infinite; will-change: transform; }
        .wiz-pill {
          transition: transform 260ms cubic-bezier(.22,1,.36,1);
          will-change: transform;
        }
        .wiz-tap {
          transition: transform 140ms cubic-bezier(.22,1,.36,1), background-color 140ms ease, opacity 140ms ease;
        }
        .wiz-tap:active { transform: scale(.94); }
        .wiz-bar {
          backdrop-filter: blur(18px) saturate(160%);
          -webkit-backdrop-filter: blur(18px) saturate(160%);
        }
        .wiz-rail {
          scrollbar-width: none; -ms-overflow-style: none;
          -webkit-overflow-scrolling: touch;
          overscroll-behavior-x: contain;
          scroll-snap-type: x proximity;
        }
        .wiz-rail::-webkit-scrollbar { display: none; }
        .wiz-friends-root { scrollbar-width: thin; scrollbar-color: hsl(var(--primary) / .35) transparent; }
        .wiz-friends-root::-webkit-scrollbar { width: 10px; height: 10px; }
        .wiz-friends-root::-webkit-scrollbar-track { background: transparent; }
        .wiz-friends-root::-webkit-scrollbar-thumb {
          background: hsl(var(--primary) / .3); border-radius: 999px;
          border: 3px solid transparent; background-clip: content-box;
        }
        .wiz-friends-root::-webkit-scrollbar-thumb:hover { background: hsl(var(--primary) / .55); background-clip: content-box; }
        .wiz-scroll { scrollbar-width: thin; scrollbar-color: hsl(var(--primary) / .3) transparent; overscroll-behavior-y: contain; -webkit-overflow-scrolling: touch; }
        .wiz-scroll::-webkit-scrollbar { width: 8px; }
        .wiz-scroll::-webkit-scrollbar-track { background: transparent; }
        .wiz-scroll::-webkit-scrollbar-thumb {
          background: hsl(var(--primary) / .28); border-radius: 999px;
          border: 2px solid transparent; background-clip: content-box;
        }
        .wiz-scroll::-webkit-scrollbar-thumb:hover { background: hsl(var(--primary) / .5); background-clip: content-box; }
        @media (prefers-reduced-motion: reduce) {
          .wiz-rise, .wiz-panel[data-state='active'], .wiz-sheet, .wiz-veil, .wiz-drift { animation: none; }
          .wiz-tap:active { transform: none; }
          .wiz-pill { transition: none; }
        }
      `}</style>

      <main
        className="relative min-h-[100dvh] w-full overflow-x-hidden bg-background text-muted-foreground antialiased"
        style={{ WebkitTapHighlightColor: 'transparent' }}
      >
        {/* Ambient light behind the glass — no grain overlay (it forced a
            full-page recomposite on every scroll frame). */}
        <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
          <div className="wiz-drift absolute -left-32 -top-32 h-[30rem] w-[30rem] rounded-full bg-primary/[0.14] blur-[80px]" />
          <div
            className="wiz-drift absolute -right-28 top-1/4 h-[26rem] w-[26rem] rounded-full bg-primary/[0.10] blur-[80px]"
            style={{ animationDelay: '-9s' }}
          />
          <div
            className="wiz-drift absolute bottom-0 left-1/3 h-[24rem] w-[24rem] rounded-full bg-muted-foreground/[0.08] blur-[80px]"
            style={{ animationDelay: '-18s' }}
          />
        </div>

        <div className="relative z-10 flex w-full items-start">
          {/* ---------------- Desktop glass sidebar ---------------- */}
          <aside
            className={`wiz-scroll sticky top-0 hidden h-[100dvh] w-[320px] shrink-0 flex-col gap-4 overflow-y-auto px-5 py-6 xl:flex 2xl:w-[360px] ${GLASS_STRONG}`}
            style={{ paddingTop: 'calc(1.5rem + env(safe-area-inset-top, 0px))' }}
          >
            <div className="flex select-none items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md shadow-primary/30">
                <Users className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground/60">
                  WizChat
                </p>
                <p className="text-[19px] font-extrabold leading-tight tracking-tight text-muted-foreground">
                  Friends
                </p>
              </div>
            </div>

            <section className={`relative overflow-hidden rounded-[26px] p-4 ${SURFACE}`}>
              <div
                aria-hidden
                className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full bg-primary/20 blur-3xl"
              />
              <div className="relative">
                <div className="flex -space-x-3">
                  {circlePreview.length > 0 ? (
                    circlePreview.map((person) => (
                      <PersonAvatar key={person.id} person={person} size="xs" stacked />
                    ))
                  ) : (
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 ring-2 ring-background">
                      <Users className="h-4 w-4 text-primary" />
                    </div>
                  )}
                </div>
                <p className="mt-3 text-[15px] font-bold tracking-tight text-muted-foreground">
                  Your circle
                </p>
                <p className="mt-0.5 text-[12.5px] text-muted-foreground/70">
                  {acceptedFriends.length}{' '}
                  {acceptedFriends.length === 1 ? 'friend' : 'friends'}
                  {pendingRequests.length > 0 && ` · ${pendingRequests.length} waiting`}
                </p>

                {pendingRequests.length > 0 && (
                  <Button
                    size="sm"
                    onClick={() => switchTab('pending')}
                    className="wiz-tap mt-3 h-9 w-full rounded-full text-[13px] font-bold shadow-sm shadow-primary/25"
                  >
                    Review requests
                  </Button>
                )}
              </div>
            </section>

            {/* Vertical sliding nav — same spring as the mini tabs */}
            <nav
              aria-label="Friend sections"
              className={`relative flex flex-col rounded-[26px] p-1 ${SURFACE}`}
            >
              <span
                aria-hidden
                className="wiz-pill absolute left-1 right-1 top-1 rounded-full bg-primary shadow-sm shadow-primary/30"
                style={{
                  height: 'calc((100% - 8px) / 3)',
                  transform: `translate3d(0, ${activeIndex * 100}%, 0)`,
                }}
              />
              {TAB_META.map((tab) => {
                const active = activeTab === tab.key;
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => switchTab(tab.key)}
                    aria-current={active}
                    className={`relative z-10 flex h-12 touch-manipulation items-center gap-3 rounded-full px-4 text-[14px] font-bold transition-colors duration-200 ${
                      active ? 'text-primary-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span className="flex-1 text-left">{tab.label}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${
                        active
                          ? 'bg-primary-foreground/25 text-primary-foreground'
                          : 'bg-muted-foreground/15 text-muted-foreground/70'
                      }`}
                    >
                      {counts[tab.key]}
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="space-y-2.5">
              <p className="px-1.5 text-[11px] font-bold uppercase tracking-[0.07em] text-muted-foreground/60">
                Display
              </p>
              <SortSelect value={sort} onChange={changeSort} full />
              <ViewToggle value={view} onChange={changeView} full />
              <FollowingFilter
                active={followingOnly}
                onToggle={toggleFollowingOnly}
                full
              />
            </div>

            <div className="mt-auto space-y-2 pt-2">
              {isOffline && (
                <div className={`flex items-center gap-2 rounded-full px-3 py-2 text-[11.5px] font-bold text-muted-foreground/70 ${SURFACE}`}>
                  <WifiOff className="h-3.5 w-3.5 shrink-0" />
                  Offline · saved friends available
                </div>
              )}
              <button
                type="button"
                onClick={() => loadFriends()}
                disabled={loading || isOffline}
                className={`wiz-tap flex h-11 w-full touch-manipulation items-center justify-center gap-2 rounded-full text-[13px] font-bold text-muted-foreground disabled:opacity-40 ${SURFACE}`}
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </aside>

          {/* ---------------- Main column ---------------- */}
          <div className="min-w-0 flex-1">
            <Tabs
              value={activeTab}
              onValueChange={(value) => setActiveTab(value as FriendsTab)}
              className="w-full"
            >
              {/* Frosted control bar */}
              <div
                className={`wiz-bar sticky top-0 z-30 transition-[background-color,border-color] duration-300 ${
                  condensed
                    ? 'border-b border-border/45 bg-background/70'
                    : 'border-b border-transparent bg-background/45'
                }`}
                style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
              >
                <div className="w-full px-4 sm:px-6 xl:px-8">
                  <header className="flex select-none items-end justify-between gap-3 pb-3 pt-3">
                    <div className="min-w-0">
                      {/* The ONLY black element on the page (white in dark). */}
                      <h1
                        className={`font-extrabold tracking-tight text-foreground transition-all duration-300 ${
                          condensed ? 'text-[20px] leading-6' : 'text-[30px] leading-9'
                        }`}
                      >
                        {activeTab === 'friends'
                          ? 'Friends'
                          : activeTab === 'pending'
                            ? 'Requests'
                            : 'Sent'}
                      </h1>
                      <div
                        className={`overflow-hidden transition-all duration-300 ${
                          condensed ? 'max-h-0 opacity-0' : 'mt-0.5 max-h-6 opacity-100'
                        }`}
                      >
                        <p className="truncate text-[12.5px] font-medium text-muted-foreground/70">
                          {acceptedFriends.length > 0
                            ? `${acceptedFriends.length} in your circle · ${pendingRequests.length} waiting`
                            : 'Your people, your connections'}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 xl:hidden">
                      {isOffline && (
                        <span className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-[11px] font-bold text-muted-foreground/70 ${SURFACE}`}>
                          <WifiOff className="h-3.5 w-3.5" />
                          Offline
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => loadFriends()}
                        disabled={loading || isOffline}
                        aria-label="Refresh friends"
                        className={`wiz-tap flex h-10 w-10 touch-manipulation items-center justify-center rounded-full text-muted-foreground/70 disabled:opacity-40 ${SURFACE}`}
                      >
                        <RefreshCw className={`h-[18px] w-[18px] ${loading ? 'animate-spin' : ''}`} />
                      </button>
                    </div>
                  </header>

                  <div className={`relative flex items-center rounded-full ${SURFACE}`}>
                    <Search className="pointer-events-none absolute left-4 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-muted-foreground/70" />
                    <Input
                      ref={searchRef}
                      placeholder="Search friends and people"
                      value={searchTerm}
                      onChange={(event) => setSearchTerm(event.target.value)}
                      aria-label="Search people by name or username"
                      className="h-11 rounded-full border-0 bg-transparent pl-11 pr-11 text-[15px] text-muted-foreground shadow-none placeholder:text-muted-foreground/60 focus-visible:ring-0"
                    />
                    {searchTerm ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          setSearchResults([]);
                        }}
                        aria-label="Clear search"
                        className="wiz-tap absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 touch-manipulation items-center justify-center rounded-full bg-muted-foreground/20 text-muted-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <kbd className="pointer-events-none absolute right-3.5 top-1/2 hidden -translate-y-1/2 rounded-md bg-muted-foreground/15 px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground/70 xl:block">
                        /
                      </kbd>
                    )}
                  </div>

                  {/* Mini tabs — sliding pill */}
                  <TabsList className={`relative my-3 grid h-11 w-full grid-cols-3 rounded-full p-1 xl:hidden ${SURFACE}`}>
                    <span
                      aria-hidden
                      className="wiz-pill absolute bottom-1 left-1 top-1 rounded-full bg-primary shadow-sm shadow-primary/30"
                      style={{
                        width: 'calc((100% - 8px) / 3)',
                        transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
                      }}
                    />
                    {TAB_META.map((tab) => {
                      const active = activeTab === tab.key;
                      return (
                        <TabsTrigger
                          key={tab.key}
                          value={tab.key}
                          className="relative z-10 flex h-full touch-manipulation items-center justify-center gap-1.5 rounded-full text-[13px] font-bold text-muted-foreground transition-colors duration-200 data-[state=active]:bg-transparent data-[state=active]:text-primary-foreground data-[state=active]:shadow-none"
                        >
                          <span className="truncate">{tab.short}</span>
                          {counts[tab.key] > 0 && (
                            <span
                              className={`rounded-full px-1.5 py-px text-[10px] font-extrabold tabular-nums ${
                                active
                                  ? 'bg-primary-foreground/25 text-primary-foreground'
                                  : 'bg-muted-foreground/15 text-muted-foreground/70'
                              }`}
                            >
                              {counts[tab.key]}
                            </span>
                          )}
                        </TabsTrigger>
                      );
                    })}
                  </TabsList>

                  {/* Tool row (mobile / tablet) */}
                  <div
                    data-wiz-rail="x"
                    className="wiz-rail -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 xl:hidden"
                  >
                    <SortSelect value={sort} onChange={changeSort} />
                    <ViewToggle value={view} onChange={changeView} />
                    <FollowingFilter
                      active={followingOnly}
                      onToggle={toggleFollowingOnly}
                    />
                  </div>

                  <div className="hidden h-3 xl:block" />
                </div>
              </div>

              <div
                className="w-full px-4 pt-4 sm:px-6 xl:px-8"
                style={{
                  paddingBottom: 'calc(7rem + env(safe-area-inset-bottom, 0px))',
                }}
              >
                {isOffline && (
                  <div className={`wiz-rise mb-4 flex items-start gap-2.5 rounded-3xl p-3.5 xl:hidden ${SURFACE}`}>
                    <WifiOff className="mt-px h-4 w-4 shrink-0 text-muted-foreground/70" />
                    <p className="text-[13px] font-medium leading-snug text-muted-foreground/70">
                      You're offline. Your saved friends are still available.
                    </p>
                  </div>
                )}

                {/* People search */}
                {isSearching && (
                  <section className="mb-6">
                    <SectionLabel title="People on WizChat" count={searchResults.length} />

                    {searchLoading && searchResults.length === 0 ? (
                      <ListSkeleton rows={3} />
                    ) : searchResults.length > 0 ? (
                      <div className={PANEL}>
                        {searchResults.map((searchUser, index) => (
                          <div
                            key={searchUser.id}
                            style={{ animationDelay: `${Math.min(index, 8) * 22}ms` }}
                            className="wiz-rise flex items-center gap-3 border-b border-border/25 px-4 py-3 last:border-b-0"
                          >
                            <Link
                              to={`/profile/${searchUser.username}`}
                              className="wiz-tap shrink-0 active:opacity-60"
                              aria-label={`View ${searchUser.name}'s profile`}
                            >
                              <PersonAvatar person={searchUser} size="sm" />
                            </Link>
                            <Link
                              to={`/profile/${searchUser.username}`}
                              className="wiz-tap min-w-0 flex-1 active:opacity-60"
                            >
                              <NameLine person={searchUser} />
                              <p className="mt-0.5 truncate text-[13px] text-muted-foreground/70">
                                @{searchUser.username}
                              </p>
                            </Link>
                            <Button
                              onClick={() => sendFriendRequest(searchUser.id)}
                              size="sm"
                              className="wiz-tap h-9 shrink-0 rounded-full px-4 text-[13px] font-bold shadow-sm shadow-primary/25"
                            >
                              <UserPlus className="mr-1 h-3.5 w-3.5" />
                              Add
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className={`wiz-rise rounded-3xl px-4 py-9 text-center ${SURFACE}`}>
                        <Search className="mx-auto mb-2 h-6 w-6 text-muted-foreground/70" />
                        <p className="text-sm font-bold text-muted-foreground">
                          No new people found
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground/70">
                          Try another name or username.
                        </p>
                      </div>
                    )}
                  </section>
                )}

                {/* ---------------- Friends ---------------- */}
                <TabsContent
                  value="friends"
                  forceMount
                  className={panelClass('friends', 'space-y-4')}
                >
                  {!isSearching && circlePreview.length > 0 && (
                    <section className={`wiz-rise relative overflow-hidden rounded-[26px] p-4 xl:hidden ${SURFACE}`}>
                      <div
                        aria-hidden
                        className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full bg-primary/20 blur-3xl"
                      />
                      <div className="relative flex items-center gap-3.5">
                        <div className="flex shrink-0 -space-x-3">
                          {circlePreview.map((person) => (
                            <PersonAvatar key={person.id} person={person} size="xs" stacked />
                          ))}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] font-bold tracking-tight text-muted-foreground">
                            Your circle
                          </p>
                          <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground/70">
                            {acceptedFriends.length}{' '}
                            {acceptedFriends.length === 1 ? 'friend' : 'friends'}
                            {pendingRequests.length > 0 && ` · ${pendingRequests.length} waiting`}
                          </p>
                        </div>
                        {pendingRequests.length > 0 && (
                          <Button
                            size="sm"
                            onClick={() => switchTab('pending')}
                            className="wiz-tap h-9 shrink-0 rounded-full px-4 text-[13px] font-bold shadow-sm shadow-primary/25"
                          >
                            Review
                          </Button>
                        )}
                      </div>
                    </section>
                  )}

                  <div className={showRail ? 'pr-6' : ''}>
                    <SectionLabel
                      title={isSearching ? 'Matching friends' : 'All friends'}
                      count={visibleFriends.length}
                    />

                    {loading && !isOffline ? (
                      view === 'grid' ? (
                        <GridSkeleton />
                      ) : (
                        <ListSkeleton rows={6} />
                      )
                    ) : visibleFriends.length === 0 ? (
                      <EmptyState
                        icon={isOffline ? WifiOff : searchTerm ? Search : Users}
                        title={
                          searchTerm
                            ? 'No friends match'
                            : followingOnly
                              ? 'No followed friends'
                              : isOffline
                                ? 'Your friends will appear here'
                                : 'No friends yet'
                        }
                        description={
                          searchTerm
                            ? 'Try a different name or username.'
                            : followingOnly
                              ? 'Turn off the Following filter to see everyone in your circle.'
                              : isOffline
                                ? "Your saved friends will be available here. They'll refresh when you're back online."
                                : 'Search for people above, send friend requests, and start building your circle.'
                        }
                      />
                    ) : view === 'grid' ? (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                        {visibleFriends.map((friend, index) => {
                          const person = getFriendUser(friend);
                          return (
                            <FriendCard
                              key={friend.id}
                              friend={friend}
                              person={person}
                              index={index}
                              isFollowing={Boolean(followingStates[person.id])}
                              busy={openingChatId === person.id}
                              onOpenChat={openChat}
                              onMore={handleMore}
                            />
                          );
                        })}
                      </div>
                    ) : letterGroups ? (
                      <div className="space-y-4">
                        {letterGroups.map(([letter, items]) => (
                          <div
                            key={letter}
                            ref={(node) => {
                              letterRefs.current[letter] = node;
                            }}
                            style={{ scrollMarginTop: 230 }}
                          >
                            <SectionLabel title={letter} count={items.length} />
                            <div className={PANEL}>
                              {items.map((friend, index) => {
                                const person = getFriendUser(friend);
                                return (
                                  <FriendRow
                                    key={friend.id}
                                    friend={friend}
                                    person={person}
                                    index={index}
                                    isFollowing={Boolean(followingStates[person.id])}
                                    busy={openingChatId === person.id}
                                    onOpenChat={openChat}
                                    onMore={handleMore}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className={PANEL}>
                        {visibleFriends.map((friend, index) => {
                          const person = getFriendUser(friend);
                          return (
                            <FriendRow
                              key={friend.id}
                              friend={friend}
                              person={person}
                              index={index}
                              isFollowing={Boolean(followingStates[person.id])}
                              busy={openingChatId === person.id}
                              onOpenChat={openChat}
                              onMore={handleMore}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                </TabsContent>

                {/* ---------------- Requests ---------------- */}
                <TabsContent value="pending" forceMount className={panelClass('pending')}>
                  <SectionLabel title="Waiting for you" count={pendingRequests.length} />

                  {pendingRequests.length > 0 ? (
                    view === 'grid' ? (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                        {pendingRequests.map((request, index) => (
                          <article
                            key={request.id}
                            style={{ animationDelay: `${Math.min(index, 8) * 22}ms` }}
                            className={`wiz-rise flex select-none flex-col p-4 ${CARD}`}
                          >
                            <Link
                              to={`/profile/${request.requester.username}`}
                              className="wiz-tap w-fit active:opacity-60"
                            >
                              <PersonAvatar person={request.requester} size="lg" />
                            </Link>
                            <div className="mt-3">
                              <NameLine person={request.requester} large />
                              <p className="mt-0.5 truncate text-[13px] text-muted-foreground/70">
                                Wants to connect
                              </p>
                            </div>
                            <div className="mt-4 flex gap-2">
                              <Button
                                onClick={() => acceptFriendRequest(request.id)}
                                size="sm"
                                className="wiz-tap h-10 flex-1 rounded-full text-[13px] font-bold shadow-sm shadow-primary/25"
                              >
                                <Check className="mr-1 h-4 w-4" />
                                Accept
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled
                                title="Decline unavailable"
                                aria-label="Decline request unavailable"
                                className="h-10 rounded-full border border-border/40 bg-muted/60 px-4 text-[13px] font-bold text-muted-foreground/70 hover:bg-muted/60 hover:text-muted-foreground/70"
                              >
                                Decline
                              </Button>
                            </div>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <div className={PANEL}>
                        {pendingRequests.map((request, index) => (
                          <article
                            key={request.id}
                            style={{ animationDelay: `${Math.min(index, 8) * 20}ms` }}
                            className="wiz-rise flex select-none items-center gap-3 border-b border-border/25 px-4 py-3.5 last:border-b-0"
                          >
                            <Link
                              to={`/profile/${request.requester.username}`}
                              className="wiz-tap shrink-0 active:opacity-60"
                            >
                              <PersonAvatar person={request.requester} />
                            </Link>
                            <div className="min-w-0 flex-1">
                              <NameLine person={request.requester} />
                              <p className="mt-0.5 truncate text-[13px] text-muted-foreground/70">
                                Wants to connect
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <Button
                                onClick={() => acceptFriendRequest(request.id)}
                                size="sm"
                                className="wiz-tap h-9 rounded-full px-4 text-[12.5px] font-bold shadow-sm shadow-primary/25"
                              >
                                <Check className="mr-1 h-3.5 w-3.5" />
                                Accept
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                disabled
                                title="Decline unavailable"
                                aria-label="Decline request unavailable"
                                className={`h-9 w-9 shrink-0 rounded-full text-muted-foreground/70 hover:bg-muted/60 hover:text-muted-foreground/70 ${SURFACE}`}
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </div>
                          </article>
                        ))}
                      </div>
                    )
                  ) : (
                    <EmptyState
                      icon={Users}
                      title="No pending requests"
                      description="You're all caught up. New friend requests will show up here."
                    />
                  )}
                </TabsContent>

                {/* ---------------- Sent ---------------- */}
                <TabsContent value="sent" forceMount className={panelClass('sent')}>
                  <SectionLabel title="Awaiting response" count={sentRequests.length} />

                  {sentRequests.length > 0 ? (
                    view === 'grid' ? (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                        {sentRequests.map((request, index) => (
                          <article
                            key={request.id}
                            style={{ animationDelay: `${Math.min(index, 8) * 22}ms` }}
                            className={`wiz-rise flex select-none flex-col p-4 ${CARD}`}
                          >
                            <Link
                              to={`/profile/${request.addressee.username}`}
                              className="wiz-tap w-fit active:opacity-60"
                            >
                              <PersonAvatar person={request.addressee} size="lg" />
                            </Link>
                            <div className="mt-3">
                              <NameLine person={request.addressee} large />
                              <p className="mt-0.5 truncate text-[13px] text-muted-foreground/70">
                                @{request.addressee.username}
                              </p>
                            </div>
                            <span className="mt-4 flex h-10 items-center justify-center gap-1.5 rounded-full border border-border/40 bg-muted/70 text-[12.5px] font-bold text-muted-foreground/70">
                              <Clock className="h-3.5 w-3.5" />
                              Pending
                            </span>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <div className={PANEL}>
                        {sentRequests.map((request, index) => (
                          <article
                            key={request.id}
                            style={{ animationDelay: `${Math.min(index, 8) * 20}ms` }}
                            className="wiz-rise flex select-none items-center gap-3 border-b border-border/25 px-4 py-3.5 last:border-b-0"
                          >
                            <Link
                              to={`/profile/${request.addressee.username}`}
                              className="wiz-tap shrink-0 active:opacity-60"
                            >
                              <PersonAvatar person={request.addressee} />
                            </Link>
                            <Link
                              to={`/profile/${request.addressee.username}`}
                              className="wiz-tap min-w-0 flex-1 active:opacity-60"
                            >
                              <NameLine person={request.addressee} />
                              <p className="mt-0.5 truncate text-[13px] text-muted-foreground/70">
                                @{request.addressee.username}
                              </p>
                            </Link>
                            <span className="flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border/40 bg-muted/70 px-3 text-[11.5px] font-bold text-muted-foreground/70">
                              <Clock className="h-3.5 w-3.5" />
                              Pending
                            </span>
                          </article>
                        ))}
                      </div>
                    )
                  ) : (
                    <EmptyState
                      icon={UserRoundPlus}
                      title="No sent requests"
                      description="When you send a friend request, you'll be able to track it here."
                    />
                  )}
                </TabsContent>

                {!loading && activeTab === 'friends' && visibleFriends.length > 6 && (
                  <div className="flex select-none items-center justify-center gap-2.5 py-8 text-muted-foreground/50">
                    <span className="h-px w-8 rounded-full bg-border" />
                    <Check className="h-3.5 w-3.5" />
                    <span className="text-[11px] font-semibold">
                      You're all caught up
                    </span>
                    <span className="h-px w-8 rounded-full bg-border" />
                  </div>
                )}
              </div>
            </Tabs>
          </div>
        </div>

        {/* ---------------- A–Z jump rail ---------------- */}
        {showRail && letterGroups && (
          <div className="fixed right-1.5 top-1/2 z-20 -translate-y-1/2">
            <div className={`flex flex-col items-center gap-0.5 rounded-full px-1 py-2 ${SURFACE}`}>
              {letterGroups.map(([letter]) => (
                <button
                  key={letter}
                  type="button"
                  onClick={() => jumpToLetter(letter)}
                  aria-label={`Jump to ${letter}`}
                  className="flex h-[15px] w-4 touch-manipulation items-center justify-center rounded-full text-[9.5px] font-extrabold text-muted-foreground/70 transition-colors duration-150 active:bg-primary active:text-primary-foreground"
                >
                  {letter}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ---------------- iOS action sheet ---------------- */}
        {sheet && (
          <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
            <button
              type="button"
              aria-label="Close options"
              onClick={() => setSheet(null)}
              className="wiz-veil absolute inset-0 bg-background/50 backdrop-blur-md"
            />

            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Options for ${sheet.person.name}`}
              className="wiz-sheet relative w-full max-w-md px-3 sm:px-0"
              style={{
                paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))',
              }}
            >
              <div className={`overflow-hidden rounded-[28px] ${GLASS_STRONG} shadow-2xl shadow-muted-foreground/20`}>
                <div className="flex justify-center pt-2.5 sm:hidden">
                  <span className="h-1 w-9 rounded-full bg-muted-foreground/30" />
                </div>

                <div className="flex items-center gap-3 border-b border-border/30 px-4 py-3.5">
                  <PersonAvatar person={sheet.person} size="sm" />
                  <div className="min-w-0 flex-1">
                    <NameLine person={sheet.person} />
                    <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground/70">
                      @{sheet.person.username}
                    </p>
                  </div>
                  {sheetFollowing && <FollowingChip />}
                </div>

                {[
                  {
                    key: 'message',
                    label: 'Send message',
                    icon: MessageSquareText,
                    tone: 'text-primary',
                    run: () => {
                      const person = sheet.person;
                      setSheet(null);
                      openChat(person);
                    },
                  },
                  {
                    key: 'profile',
                    label: 'View profile',
                    icon: UserRound,
                    tone: 'text-muted-foreground/70',
                    run: () => {
                      const person = sheet.person;
                      setSheet(null);
                      navigate(`/profile/${person.username}`);
                    },
                  },
                  {
                    key: 'follow',
                    label: sheetFollowing ? 'Unfollow' : 'Follow',
                    icon: sheetFollowing ? UserCheck : UserPlus,
                    tone: 'text-primary',
                    run: () => {
                      const person = sheet.person;
                      const state = Boolean(followingStates[person.id]);
                      setSheet(null);
                      handleFollowToggle(person.id, state);
                    },
                  },
                  {
                    key: 'copy',
                    label: 'Copy username',
                    icon: Copy,
                    tone: 'text-muted-foreground/70',
                    run: () => {
                      const person = sheet.person;
                      setSheet(null);
                      copyUsername(person);
                    },
                  },
                ].map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.key}
                      type="button"
                      onClick={action.run}
                      className="wiz-tap flex w-full touch-manipulation items-center gap-3 border-b border-border/25 px-5 py-4 text-left text-[15px] font-semibold text-muted-foreground active:bg-muted/50"
                    >
                      <Icon className={`h-[18px] w-[18px] ${action.tone}`} />
                      {action.label}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    const { friend, person } = sheet;
                    setSheet(null);
                    setConfirmRemove({ friendId: friend.id, friendUser: person });
                  }}
                  className="wiz-tap flex w-full touch-manipulation items-center gap-3 px-5 py-4 text-left text-[15px] font-semibold text-destructive active:bg-destructive/10"
                >
                  <UserMinus className="h-[18px] w-[18px]" />
                  Remove friend
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSheet(null)}
                className={`wiz-tap mt-2 h-14 w-full touch-manipulation rounded-[28px] text-[16px] font-bold text-muted-foreground ${GLASS_STRONG}`}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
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
            handleRemoveFriend(confirmRemove.friendId, confirmRemove.friendUser);
          }
        }}
      />
    </Layout>
  );
};

export default Friends;
