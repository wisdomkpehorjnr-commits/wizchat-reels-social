import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Layout from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import {
  AlertCircle,
  Check,
  ChevronRight,
  Flame,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';

const TOPICS_CACHE_KEY = 'wizchat_topics_cache';
const REMOVED_ROOM_IDS = new Set([
  '69af114b-3419-45ac-9bc3-0d40c2f7b080',
  'cb2fe813-3372-4be0-b2d7-432d69d7bd5b',
]);
const TOPICS_MIN_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

const normalizeTopicRoomName = (name: string) => {
  const normalized = (name || '').trim().toLowerCase();
  if (normalized === 'reel review zone') return 'Trending News';
  return name;
};

interface TopicRoomType {
  id: string;
  name: string;
  description: string;
  participant_count?: number;
  isJoined?: boolean;
}

interface TopicsStore {
  rooms: TopicRoomType[];
  lastFetchTime: number;
  isInitialized: boolean;
}

const topicsStore: TopicsStore = {
  rooms: [],
  lastFetchTime: 0,
  isInitialized: false,
};

(() => {
  if (topicsStore.isInitialized) return;

  try {
    const cached = localStorage.getItem(TOPICS_CACHE_KEY);

    if (cached) {
      const parsed = JSON.parse(cached);

      if (parsed?.data && Array.isArray(parsed.data)) {
        topicsStore.rooms = parsed.data
          .filter((room: TopicRoomType) => !REMOVED_ROOM_IDS.has(room.id))
          .map((room: TopicRoomType) => ({
            ...room,
            name: normalizeTopicRoomName(room.name),
          }));

        topicsStore.lastFetchTime = parsed.timestamp || 0;
      }
    }
  } catch (error) {
    console.debug('[Topics] Cache hydration failed:', error);
  }

  topicsStore.isInitialized = true;
})();

const saveTopicsToCache = (rooms: TopicRoomType[]) => {
  try {
    localStorage.setItem(
      TOPICS_CACHE_KEY,
      JSON.stringify({
        data: rooms,
        timestamp: Date.now(),
      })
    );

    topicsStore.rooms = rooms;
    topicsStore.lastFetchTime = Date.now();
  } catch (error) {
    console.debug('[Topics] Failed to cache topics:', error);
  }
};

/* ------------------------------------------------------------------ */
/* Community identity system — every room owns a stable colour + mark  */
/* ------------------------------------------------------------------ */

type Identity = {
  surface: string;
  glyph: string;
  glow: string;
  pulse: string;
};

const IDENTITIES: Identity[] = [
  {
    surface: 'bg-emerald-500/10 dark:bg-emerald-400/12',
    glyph: 'text-emerald-600 dark:text-emerald-400',
    glow: 'bg-emerald-500/15 dark:bg-emerald-400/15',
    pulse: 'bg-emerald-500',
  },
  {
    surface: 'bg-teal-500/10 dark:bg-teal-400/12',
    glyph: 'text-teal-600 dark:text-teal-400',
    glow: 'bg-teal-500/15 dark:bg-teal-400/15',
    pulse: 'bg-teal-500',
  },
  {
    surface: 'bg-cyan-500/10 dark:bg-cyan-400/12',
    glyph: 'text-cyan-600 dark:text-cyan-400',
    glow: 'bg-cyan-500/15 dark:bg-cyan-400/15',
    pulse: 'bg-cyan-500',
  },
  {
    surface: 'bg-sky-500/10 dark:bg-sky-400/12',
    glyph: 'text-sky-600 dark:text-sky-400',
    glow: 'bg-sky-500/15 dark:bg-sky-400/15',
    pulse: 'bg-sky-500',
  },
  {
    surface: 'bg-indigo-500/10 dark:bg-indigo-400/12',
    glyph: 'text-indigo-600 dark:text-indigo-400',
    glow: 'bg-indigo-500/15 dark:bg-indigo-400/15',
    pulse: 'bg-indigo-500',
  },
  {
    surface: 'bg-violet-500/10 dark:bg-violet-400/12',
    glyph: 'text-violet-600 dark:text-violet-400',
    glow: 'bg-violet-500/15 dark:bg-violet-400/15',
    pulse: 'bg-violet-500',
  },
  {
    surface: 'bg-amber-500/10 dark:bg-amber-400/12',
    glyph: 'text-amber-600 dark:text-amber-400',
    glow: 'bg-amber-500/15 dark:bg-amber-400/15',
    pulse: 'bg-amber-500',
  },
  {
    surface: 'bg-rose-500/10 dark:bg-rose-400/12',
    glyph: 'text-rose-600 dark:text-rose-400',
    glow: 'bg-rose-500/15 dark:bg-rose-400/15',
    pulse: 'bg-rose-500',
  },
];

const hashString = (value: string) => {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
};

const getIdentity = (room: TopicRoomType): Identity =>
  IDENTITIES[hashString(room.id || room.name || 'room') % IDENTITIES.length];

const getMonogram = (name: string) => {
  const words = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return 'W';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
};

const formatCount = (value: number) => {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `${value}`;
};

const formatUpdated = (timestamp: number) => {
  if (!timestamp) return null;
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return 'Updated just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Updated ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Updated ${hours}h ago`;
  return `Updated ${Math.floor(hours / 24)}d ago`;
};

type FilterKey = 'all' | 'joined' | 'popular';

const SEGMENTS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'Discover' },
  { key: 'joined', label: 'Joined' },
  { key: 'popular', label: 'Popular' },
];

/* ------------------------------------------------------------------ */
/* Skeleton that mirrors the real row geometry                         */
/* ------------------------------------------------------------------ */

const TopicRowSkeleton = ({ delay }: { delay: number }) => (
  <div
    className="wiz-rise flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-3"
    style={{ animationDelay: `${delay}ms` }}
  >
    <div className="h-[52px] w-[52px] shrink-0 animate-pulse rounded-2xl bg-muted" />
    <div className="min-w-0 flex-1 space-y-2">
      <div className="h-3.5 w-2/5 animate-pulse rounded-full bg-muted" />
      <div className="h-3 w-4/5 animate-pulse rounded-full bg-muted/70" />
      <div className="h-2.5 w-1/4 animate-pulse rounded-full bg-muted/60" />
    </div>
    <div className="h-9 w-[70px] shrink-0 animate-pulse rounded-full bg-muted" />
  </div>
);

const Topics = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const hasCachedData = topicsStore.rooms.length > 0;

  const [rooms, setRooms] = useState<TopicRoomType[]>(topicsStore.rooms);
  const [loading, setLoading] = useState(!hasCachedData);
  const [error, setError] = useState<Error | null>(null);
  const [dataLoaded, setDataLoaded] = useState(hasCachedData);
  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [condensed, setCondensed] = useState(false);
  const hasLoadedRef = useRef(false);

  const loadRooms = useCallback(async (silent = false) => {
    try {
      if (!silent && !topicsStore.rooms.length) {
        setLoading(true);
      }

      setError(null);

      const { data, error: fetchError } = await supabase
        .from('topic_rooms')
        .select('*');

      if (fetchError) throw fetchError;

      const roomsWithCounts = await Promise.all(
        (data || [])
          .filter((room) => !REMOVED_ROOM_IDS.has(room.id))
          .map(async (room) => {
            const { count } = await supabase
              .from('room_participants')
              .select('*', { count: 'exact', head: true })
              .eq('room_id', room.id);

            let isJoined = false;

            if (user?.id) {
              const { data: participant } = await supabase
                .from('room_participants')
                .select('id')
                .eq('room_id', room.id)
                .eq('user_id', user.id)
                .maybeSingle();

              isJoined = !!participant;
            }

            return {
              ...room,
              participant_count: count || 0,
              isJoined,
              name: normalizeTopicRoomName(room.name),
            };
          })
      );

      setRooms(roomsWithCounts);
      saveTopicsToCache(roomsWithCounts);
      setDataLoaded(true);
    } catch (err) {
      console.error('Error loading rooms:', err);

      if (!silent) {
        const loadError = err instanceof Error
          ? err
          : new Error('Failed to load rooms');

        setError(loadError);

        toast({
          title: 'Error',
          description: 'Failed to load topic rooms',
          variant: 'destructive',
        });
      }
    } finally {
      setLoading(false);
    }
  }, [user?.id, toast]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      loadRooms(true);
    };

    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadRooms]);

  useEffect(() => {
    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true;

      const timeSinceLastFetch = Date.now() - topicsStore.lastFetchTime;
      const isCacheStale =
        timeSinceLastFetch > TOPICS_MIN_REFRESH_INTERVAL_MS;

      if (hasCachedData && !isCacheStale) {
        setLoading(false);
      } else if (navigator.onLine) {
        loadRooms(hasCachedData);
      } else {
        setLoading(false);
      }
    }

    if (user?.id) {
      const channel = supabase
        .channel('room_participants_changes')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'room_participants',
          },
          () => {
            loadRooms(true);
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [user?.id, hasCachedData, loadRooms]);

  // Condense the app bar on real vertical scroll (works with window or any
  // nested scroll container). Horizontal carousels are ignored.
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

  const handleRefresh = useCallback(async () => {
    if (refreshing || isOffline) return;
    setRefreshing(true);
    await loadRooms(false);
    setRefreshing(false);
  }, [refreshing, isOffline, loadRooms]);

  const handleJoinRoom = async (
    roomId: string,
    event: React.MouseEvent
  ) => {
    event.stopPropagation();

    if (!user?.id) {
      toast({
        title: 'Authentication Required',
        description: 'Please log in to join topic rooms',
        variant: 'destructive',
      });
      return;
    }

    setJoiningRoomId(roomId);

    try {
      const { error: joinError } = await supabase
        .from('room_participants')
        .upsert(
          {
            room_id: roomId,
            user_id: user.id,
            joined_at: new Date().toISOString(),
          },
          {
            onConflict: 'room_id,user_id',
            ignoreDuplicates: true,
          }
        );

      if (joinError) throw joinError;

      setRooms((previous) => {
        const updated = previous.map((room) =>
          room.id === roomId
            ? {
                ...room,
                isJoined: true,
                participant_count:
                  (room.participant_count || 0) +
                  (room.isJoined ? 0 : 1),
              }
            : room
        );

        saveTopicsToCache(updated);
        return updated;
      });

      toast({
        title: 'Success!',
        description: "You've successfully joined the topic room!",
      });

      setTimeout(() => {
        navigate(`/topic-room/${roomId}`);
      }, 500);
    } catch (err: any) {
      console.error('Error joining room:', err);

      toast({
        title: 'Error',
        description: err.message || 'Failed to join room. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setJoiningRoomId(null);
    }
  };

  const handleOpenRoom = (
    roomId: string,
    event: React.MouseEvent
  ) => {
    event.stopPropagation();
    navigate(`/topic-room/${roomId}`);
  };

  const searchedRooms = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();

    return rooms.filter((room) => {
      if (REMOVED_ROOM_IDS.has(room.id)) return false;
      if (!term) return true;

      return (
        room.name.toLowerCase().includes(term) ||
        (room.description || '').toLowerCase().includes(term)
      );
    });
  }, [rooms, searchTerm]);

  const visibleRooms = useMemo(() => {
    if (filter === 'joined') {
      return searchedRooms.filter((room) => room.isJoined);
    }

    if (filter === 'popular') {
      return [...searchedRooms].sort(
        (a, b) => (b.participant_count || 0) - (a.participant_count || 0)
      );
    }

    return searchedRooms;
  }, [searchedRooms, filter]);

  const featuredRooms = useMemo(() => {
    if (filter !== 'all' || searchTerm.trim()) return [];
    if (rooms.length < 3) return [];

    return [...rooms]
      .filter((room) => !REMOVED_ROOM_IDS.has(room.id))
      .sort(
        (a, b) => (b.participant_count || 0) - (a.participant_count || 0)
      )
      .slice(0, 6);
  }, [rooms, filter, searchTerm]);

  const liveIds = useMemo(() => {
    const top = [...rooms]
      .filter((room) => (room.participant_count || 0) > 0)
      .sort(
        (a, b) => (b.participant_count || 0) - (a.participant_count || 0)
      )
      .slice(0, 3);

    return new Set(top.map((room) => room.id));
  }, [rooms]);

  const joinedCount = useMemo(
    () => rooms.filter((room) => room.isJoined).length,
    [rooms]
  );

  const totalMembers = useMemo(
    () => rooms.reduce((sum, room) => sum + (room.participant_count || 0), 0),
    [rooms]
  );

  const updatedLabel = formatUpdated(topicsStore.lastFetchTime);
  const activeIndex = SEGMENTS.findIndex((segment) => segment.key === filter);

  const sectionTitle = searchTerm.trim()
    ? 'Search results'
    : filter === 'joined'
      ? 'Your communities'
      : filter === 'popular'
        ? 'Most popular'
        : 'All communities';

  return (
    <Layout>
      <style>{`
        @keyframes wizRise {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes wizLivePulse {
          0% { transform: scale(1); opacity: 0.55; }
          70% { transform: scale(2.4); opacity: 0; }
          100% { transform: scale(2.4); opacity: 0; }
        }
        .wiz-rise {
          animation: wizRise 0.34s cubic-bezier(0.22, 1, 0.36, 1) backwards;
        }
        .wiz-live-ping {
          animation: wizLivePulse 1.9s cubic-bezier(0, 0, 0.2, 1) infinite;
        }
        .wiz-rail {
          scrollbar-width: none;
          -ms-overflow-style: none;
          -webkit-overflow-scrolling: touch;
          scroll-snap-type: x mandatory;
          overscroll-behavior-x: contain;
        }
        .wiz-rail::-webkit-scrollbar { display: none; }
        .wiz-press {
          transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1),
                      background-color 160ms ease, border-color 160ms ease;
        }
        .wiz-press:active { transform: scale(0.975); }
        @media (prefers-reduced-motion: reduce) {
          .wiz-rise, .wiz-live-ping { animation: none; }
          .wiz-press:active { transform: none; }
        }
      `}</style>

      <main
        className="min-h-[100dvh] w-full bg-background text-foreground antialiased"
        style={{
          WebkitTapHighlightColor: 'transparent',
          paddingBottom: 'calc(6.5rem + env(safe-area-inset-bottom, 0px))',
        }}
      >
        {/* ---------------- Condensing native app bar ---------------- */}
        <div
          className={`sticky top-0 z-30 bg-background/80 backdrop-blur-2xl transition-[box-shadow,border-color] duration-300 ${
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
                  Topics
                </h1>

                <div
                  className={`overflow-hidden transition-all duration-300 ${
                    condensed ? 'max-h-0 opacity-0' : 'mt-1 max-h-6 opacity-100'
                  }`}
                >
                  <p className="truncate text-xs font-medium text-muted-foreground">
                    {rooms.length > 0
                      ? `${formatCount(rooms.length)} communities · ${formatCount(totalMembers)} members`
                      : 'Find your community'}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {isOffline && (
                  <span className="flex h-8 items-center gap-1.5 rounded-full bg-amber-500/12 px-2.5 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                    <WifiOff className="h-3.5 w-3.5" />
                    Offline
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={isOffline || refreshing}
                  aria-label="Refresh communities"
                  className="wiz-press flex h-10 w-10 touch-manipulation items-center justify-center rounded-full bg-muted/80 text-foreground/70 disabled:opacity-40"
                >
                  <RefreshCw
                    className={`h-[18px] w-[18px] ${refreshing ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>
            </header>

            {/* Search */}
            <div className="relative flex h-11 items-center rounded-2xl bg-muted/70 transition-[background-color,box-shadow] duration-200 focus-within:bg-muted focus-within:ring-2 focus-within:ring-primary/25">
              <Search className="pointer-events-none absolute left-3.5 h-[17px] w-[17px] text-muted-foreground" />

              <input
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search communities"
                aria-label="Search topic rooms"
                className="h-full w-full rounded-2xl bg-transparent pl-11 pr-11 text-[15px] text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
              />

              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Clear search"
                  className="wiz-press absolute right-2.5 flex h-7 w-7 touch-manipulation items-center justify-center rounded-full bg-muted-foreground/20 text-muted-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Segmented control with sliding indicator */}
            <div
              role="tablist"
              aria-label="Filter communities"
              className="relative my-2.5 flex h-10 select-none items-center rounded-full bg-muted/70 p-1"
            >
              <span
                aria-hidden
                className="absolute bottom-1 left-1 top-1 rounded-full bg-primary shadow-sm shadow-primary/30 transition-transform duration-300"
                style={{
                  width: 'calc((100% - 8px) / 3)',
                  transform: `translateX(${Math.max(0, activeIndex) * 100}%)`,
                  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />

              {SEGMENTS.map((segment) => {
                const active = filter === segment.key;

                return (
                  <button
                    key={segment.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(segment.key)}
                    className={`relative z-10 flex h-full flex-1 touch-manipulation items-center justify-center gap-1.5 rounded-full text-[13px] font-bold transition-colors duration-200 ${
                      active
                        ? 'text-primary-foreground'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {segment.label}
                    {segment.key === 'joined' && joinedCount > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-px text-[10px] font-extrabold tabular-nums ${
                          active
                            ? 'bg-white/25 text-primary-foreground'
                            : 'bg-muted-foreground/15 text-muted-foreground'
                        }`}
                      >
                        {joinedCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mx-auto w-full max-w-3xl px-4 pt-3">
          {/* Offline notice */}
          {isOffline && (
            <div className="wiz-rise mb-4 flex items-start gap-2.5 rounded-2xl bg-amber-500/10 p-3.5">
              <WifiOff className="mt-px h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <p className="text-[13px] font-medium leading-snug text-amber-700 dark:text-amber-300">
                You're offline. Saved communities stay available and everything
                syncs when you reconnect.
              </p>
            </div>
          )}

          {/* ---------------- Featured rail ---------------- */}
          {featuredRooms.length > 0 && (
            <section className="mb-6">
              <div className="mb-2.5 flex select-none items-center gap-2 px-0.5">
                <Flame className="h-4 w-4 text-primary" />
                <h2 className="text-[15px] font-extrabold tracking-tight text-foreground">
                  Featured
                </h2>

                <button
                  type="button"
                  onClick={() => setFilter('popular')}
                  className="wiz-press ml-auto flex touch-manipulation items-center gap-0.5 rounded-full py-1 pl-2 text-[13px] font-bold text-primary"
                >
                  See all
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="wiz-rail -mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
                {featuredRooms.map((room, index) => {
                  const identity = getIdentity(room);
                  const count = room.participant_count || 0;
                  const busy = joiningRoomId === room.id;

                  return (
                    <article
                      key={room.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Open ${normalizeTopicRoomName(room.name)}`}
                      onClick={() => navigate(`/topic-room/${room.id}`)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          navigate(`/topic-room/${room.id}`);
                        }
                      }}
                      style={{
                        animationDelay: `${Math.min(index, 6) * 55}ms`,
                        scrollSnapAlign: 'start',
                      }}
                      className="wiz-rise wiz-press relative flex w-[248px] shrink-0 cursor-pointer touch-manipulation select-none flex-col overflow-hidden rounded-3xl border border-border/60 bg-card p-4"
                    >
                      <span
                        aria-hidden
                        className={`pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full blur-2xl ${identity.glow}`}
                      />

                      <div className="relative flex items-start justify-between">
                        <div
                          className={`flex h-12 w-12 items-center justify-center rounded-2xl ${identity.surface}`}
                        >
                          <span
                            className={`text-[15px] font-extrabold tracking-tight ${identity.glyph}`}
                          >
                            {getMonogram(room.name)}
                          </span>
                        </div>

                        {liveIds.has(room.id) && (
                          <span className="relative mt-1 flex h-2 w-2">
                            <span
                              className={`wiz-live-ping absolute inline-flex h-full w-full rounded-full ${identity.pulse}`}
                            />
                            <span
                              className={`relative inline-flex h-2 w-2 rounded-full ${identity.pulse}`}
                            />
                          </span>
                        )}
                      </div>

                      <h3 className="relative mt-3 truncate text-[15px] font-bold text-foreground">
                        {normalizeTopicRoomName(room.name)}
                      </h3>

                      <p className="relative mt-1 line-clamp-2 h-9 text-[12.5px] leading-[18px] text-muted-foreground">
                        {room.description || 'Join the discussion'}
                      </p>

                      <div className="relative mt-2.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-muted-foreground">
                        <Users className="h-3.5 w-3.5" />
                        {formatCount(count)} {count === 1 ? 'member' : 'members'}
                      </div>

                      {room.isJoined ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="relative mt-3 h-9 w-full rounded-full bg-muted text-[13px] font-bold text-foreground hover:bg-muted/80"
                          onClick={(event) => handleOpenRoom(room.id, event)}
                        >
                          Open
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          className="relative mt-3 h-9 w-full rounded-full text-[13px] font-bold shadow-sm shadow-primary/25"
                          onClick={(event) => handleJoinRoom(room.id, event)}
                          disabled={busy || isOffline}
                        >
                          {busy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            'Join'
                          )}
                        </Button>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* ---------------- Section header ---------------- */}
          <div className="mb-2.5 flex select-none items-center gap-2 px-0.5">
            <h2 className="text-[15px] font-extrabold tracking-tight text-foreground">
              {sectionTitle}
            </h2>

            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-muted-foreground">
              {visibleRooms.length}
            </span>

            {updatedLabel && !loading && (
              <span className="ml-auto truncate text-[11px] font-medium text-muted-foreground/80">
                {updatedLabel}
              </span>
            )}
          </div>

          {/* ---------------- States ---------------- */}
          {loading && !dataLoaded ? (
            <div className="space-y-2">
              {[0, 1, 2, 3, 4].map((index) => (
                <TopicRowSkeleton key={index} delay={index * 60} />
              ))}
            </div>
          ) : visibleRooms.length === 0 ? (
            <div className="wiz-rise flex min-h-[44vh] flex-col items-center justify-center rounded-3xl border border-border/60 bg-card px-6 py-10 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-primary/10">
                {searchTerm ? (
                  <Search className="h-7 w-7 text-primary" />
                ) : filter === 'joined' ? (
                  <Users className="h-7 w-7 text-primary" />
                ) : isOffline ? (
                  <WifiOff className="h-7 w-7 text-primary" />
                ) : (
                  <MessageCircle className="h-7 w-7 text-primary" />
                )}
              </div>

              <h3 className="text-[17px] font-extrabold tracking-tight text-foreground">
                {searchTerm
                  ? 'No matches found'
                  : filter === 'joined'
                    ? 'Nothing joined yet'
                    : isOffline
                      ? 'No saved communities'
                      : 'No communities yet'}
              </h3>

              <p className="mt-1.5 max-w-[16rem] text-[13.5px] leading-relaxed text-muted-foreground">
                {searchTerm
                  ? 'Try a different name or keyword.'
                  : filter === 'joined'
                    ? 'Join a community and it will live here for quick access.'
                    : isOffline
                      ? 'Reconnect to discover what people are talking about.'
                      : 'New communities will appear here soon.'}
              </p>

              {searchTerm ? (
                <Button
                  className="mt-5 h-10 rounded-full px-6 text-[13px] font-bold"
                  onClick={() => setSearchTerm('')}
                >
                  Clear search
                </Button>
              ) : filter === 'joined' ? (
                <Button
                  className="mt-5 h-10 rounded-full px-6 text-[13px] font-bold"
                  onClick={() => setFilter('all')}
                >
                  Discover communities
                </Button>
              ) : isOffline ? (
                <Button
                  variant="secondary"
                  className="mt-5 h-10 rounded-full bg-muted px-6 text-[13px] font-bold text-foreground hover:bg-muted/80"
                  onClick={() => navigate('/')}
                >
                  Back to Home
                </Button>
              ) : null}
            </div>
          ) : (
            /* ---------------- Community feed ---------------- */
            <section aria-label="Topic rooms" className="space-y-2">
              {visibleRooms.map((room, index) => {
                const identity = getIdentity(room);
                const count = room.participant_count || 0;
                const busy = joiningRoomId === room.id;

                return (
                  <article
                    key={room.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Open ${normalizeTopicRoomName(room.name)}`}
                    onClick={() => navigate(`/topic-room/${room.id}`)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        navigate(`/topic-room/${room.id}`);
                      }
                    }}
                    style={{ animationDelay: `${Math.min(index, 10) * 35}ms` }}
                    className="wiz-rise wiz-press flex cursor-pointer touch-manipulation select-none items-center gap-3 rounded-2xl border border-border/60 bg-card p-3 active:bg-muted/40"
                  >
                    <div
                      className={`flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl ${identity.surface}`}
                    >
                      <span
                        className={`text-[16px] font-extrabold tracking-tight ${identity.glyph}`}
                      >
                        {getMonogram(room.name)}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate text-[15px] font-bold leading-tight text-foreground">
                          {normalizeTopicRoomName(room.name)}
                        </h3>

                        {room.isJoined && (
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary">
                            <Check className="h-2.5 w-2.5 text-primary-foreground" strokeWidth={3.5} />
                          </span>
                        )}
                      </div>

                      <p className="mt-0.5 line-clamp-1 text-[13px] leading-snug text-muted-foreground">
                        {room.description || 'Join the discussion'}
                      </p>

                      <div className="mt-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-muted-foreground">
                        <Users className="h-3 w-3" />
                        <span className="tabular-nums">{formatCount(count)}</span>
                        <span>{count === 1 ? 'member' : 'members'}</span>

                        {liveIds.has(room.id) && (
                          <>
                            <span className="text-muted-foreground/40">·</span>
                            <span className="relative flex h-1.5 w-1.5">
                              <span
                                className={`wiz-live-ping absolute inline-flex h-full w-full rounded-full ${identity.pulse}`}
                              />
                              <span
                                className={`relative inline-flex h-1.5 w-1.5 rounded-full ${identity.pulse}`}
                              />
                            </span>
                            <span className={identity.glyph}>Active</span>
                          </>
                        )}
                      </div>
                    </div>

                    {room.isJoined ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-9 shrink-0 rounded-full bg-muted px-4 text-[13px] font-bold text-foreground hover:bg-muted/80"
                        onClick={(event) => handleOpenRoom(room.id, event)}
                      >
                        Open
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className="h-9 shrink-0 rounded-full px-4 text-[13px] font-bold shadow-sm shadow-primary/25"
                        onClick={(event) => handleJoinRoom(room.id, event)}
                        disabled={busy || isOffline}
                      >
                        {busy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          'Join'
                        )}
                      </Button>
                    )}
                  </article>
                );
              })}
            </section>
          )}

          {error && (
            <div className="wiz-rise mt-4 flex items-start gap-2.5 rounded-2xl bg-destructive/10 p-3.5">
              <AlertCircle className="mt-px h-4 w-4 shrink-0 text-destructive" />
              <p className="text-[13px] font-medium leading-snug text-destructive">
                Couldn't refresh communities. Your saved rooms are still available.
              </p>
            </div>
          )}
        </div>
      </main>
    </Layout>
  );
};

export default Topics;
