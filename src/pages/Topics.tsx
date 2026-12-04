import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Layout from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import {
  AlertCircle,
  Check,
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
import { ListSkeleton } from '@/components/SkeletonLoaders';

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

type FilterKey = 'all' | 'joined' | 'popular';

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'joined', label: 'Joined' },
  { key: 'popular', label: 'Popular' },
];

const formatCount = (value: number) => {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `${value}`;
};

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

  // Manual refresh only — the tab never reloads on its own.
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

  const visibleRooms = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();

    let list = rooms.filter((room) => {
      if (REMOVED_ROOM_IDS.has(room.id)) return false;
      if (!term) return true;

      return (
        room.name.toLowerCase().includes(term) ||
        (room.description || '').toLowerCase().includes(term)
      );
    });

    if (filter === 'joined') {
      list = list.filter((room) => room.isJoined);
    } else if (filter === 'popular') {
      list = [...list].sort(
        (a, b) => (b.participant_count || 0) - (a.participant_count || 0)
      );
    }

    return list;
  }, [rooms, searchTerm, filter]);

  const sectionTitle = searchTerm
    ? 'Search results'
    : filter === 'joined'
      ? 'Your communities'
      : filter === 'popular'
        ? 'Most popular'
        : 'Discover communities';

  return (
    <Layout>
      <style>{`
        @keyframes wizTopicsFade {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .wiz-topics-fade {
          animation: wizTopicsFade 0.25s cubic-bezier(0.22, 1, 0.36, 1) backwards;
        }
        .wiz-topics-scroll {
          scrollbar-width: none;
          -ms-overflow-style: none;
        }
        .wiz-topics-scroll::-webkit-scrollbar { display: none; }
        @media (prefers-reduced-motion: reduce) {
          .wiz-topics-fade { animation: none; }
        }
      `}</style>

      <main
        className="min-h-[100dvh] w-full bg-background text-foreground antialiased"
        style={{
          WebkitTapHighlightColor: 'transparent',
          paddingBottom: 'calc(6rem + env(safe-area-inset-bottom, 0px))',
        }}
      >
        {/* Sticky native app bar */}
        <div
          className="sticky top-0 z-30 border-b border-border/40 bg-background/85 backdrop-blur-xl"
          style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 10px)' }}
        >
          <div className="px-4 sm:px-6 lg:px-8">
            <header className="mb-3 flex select-none items-center justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-[26px] font-extrabold leading-none tracking-tight text-foreground">
                  Topics
                </h1>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Find your community
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {isOffline && (
                  <span className="flex h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-[11px] font-semibold text-muted-foreground">
                    <WifiOff className="h-3.5 w-3.5" />
                    Offline
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={isOffline || refreshing}
                  aria-label="Refresh communities"
                  className="flex h-10 w-10 touch-manipulation items-center justify-center rounded-full bg-muted text-muted-foreground transition duration-150 active:scale-90 disabled:opacity-40"
                >
                  <RefreshCw
                    className={`h-[18px] w-[18px] ${refreshing ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>
            </header>

            {/* Pill search */}
            <div className="relative mb-3 flex h-11 items-center rounded-full bg-muted/70 transition-[background-color,box-shadow] duration-150 focus-within:bg-muted focus-within:ring-2 focus-within:ring-primary/20">
              <Search className="pointer-events-none absolute left-4 h-4 w-4 text-muted-foreground" />

              <input
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search topic rooms"
                aria-label="Search topic rooms"
                className="h-full w-full rounded-full bg-transparent pl-11 pr-11 text-sm text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
              />

              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 flex h-7 w-7 touch-manipulation items-center justify-center rounded-full bg-muted-foreground/15 text-muted-foreground transition duration-150 active:scale-90"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Filter pills */}
            <div className="wiz-topics-scroll flex select-none gap-2 overflow-x-auto pb-3">
              {FILTERS.map((chip) => {
                const active = filter === chip.key;

                return (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setFilter(chip.key)}
                    aria-pressed={active}
                    className={`flex h-8 shrink-0 touch-manipulation items-center rounded-full px-4 text-xs font-bold transition duration-150 active:scale-95 ${
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-4 pt-4 sm:px-6 lg:px-8">
          {/* Section header */}
          <div className="mb-2.5 flex select-none items-center px-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {sectionTitle}
            </h2>

            <span className="ml-auto text-xs font-semibold text-muted-foreground">
              {visibleRooms.length} {visibleRooms.length === 1 ? 'room' : 'rooms'}
            </span>
          </div>

          {/* Loading */}
          {loading && !dataLoaded ? (
            <div className="overflow-hidden rounded-3xl border border-border/40 bg-card p-4">
              <ListSkeleton itemType="topic" count={4} />
            </div>
          ) : visibleRooms.length === 0 ? (
            /* Empty state */
            <div className="wiz-topics-fade flex min-h-[42vh] flex-col items-center justify-center rounded-3xl border border-border/40 bg-card px-6 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-muted">
                {searchTerm ? (
                  <Search className="h-7 w-7 text-muted-foreground" />
                ) : filter === 'joined' ? (
                  <Users className="h-7 w-7 text-muted-foreground" />
                ) : isOffline ? (
                  <WifiOff className="h-7 w-7 text-muted-foreground" />
                ) : (
                  <MessageCircle className="h-7 w-7 text-muted-foreground" />
                )}
              </div>

              <h3 className="text-base font-bold text-foreground">
                {searchTerm
                  ? 'No matching rooms'
                  : filter === 'joined'
                    ? 'No communities joined yet'
                    : isOffline
                      ? 'No saved topic rooms'
                      : 'No topic rooms yet'}
              </h3>

              <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
                {searchTerm
                  ? 'Try another search term.'
                  : filter === 'joined'
                    ? 'Tap Join on any community to make it yours.'
                    : isOffline
                      ? 'Connect to the internet to discover communities.'
                      : 'Check back soon for new communities.'}
              </p>

              {searchTerm && (
                <Button
                  variant="ghost"
                  className="mt-3 rounded-full font-bold text-primary transition duration-150 active:scale-95"
                  onClick={() => setSearchTerm('')}
                >
                  Clear search
                </Button>
              )}

              {!searchTerm && filter === 'joined' && (
                <Button
                  variant="outline"
                  className="mt-4 rounded-full font-bold transition duration-150 active:scale-95"
                  onClick={() => setFilter('all')}
                >
                  Explore communities
                </Button>
              )}

              {!searchTerm && filter !== 'joined' && isOffline && (
                <Button
                  variant="outline"
                  className="mt-4 rounded-full font-bold transition duration-150 active:scale-95"
                  onClick={() => navigate('/')}
                >
                  Back to Home
                </Button>
              )}
            </div>
          ) : (
            /* Grouped native list */
            <section
              aria-label="Topic rooms"
              className="wiz-topics-fade overflow-hidden rounded-3xl border border-border/40 bg-card"
            >
              {visibleRooms.map((room, index) => {
                const count = room.participant_count || 0;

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
                    className={`flex cursor-pointer touch-manipulation select-none items-center gap-3 px-4 py-3.5 transition-colors duration-150 active:bg-muted/60 ${
                      index !== visibleRooms.length - 1
                        ? 'border-b border-border/30'
                        : ''
                    }`}
                  >
                    {/* Monochrome community mark */}
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10">
                      <MessageCircle className="h-5 w-5 text-primary" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-[15px] font-bold text-foreground">
                        {normalizeTopicRoomName(room.name)}
                      </h3>

                      <p className="mt-0.5 line-clamp-1 text-[13px] leading-relaxed text-muted-foreground">
                        {room.description || 'Join the discussion'}
                      </p>

                      <span className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                        <Users className="h-3 w-3" />
                        {formatCount(count)} {count === 1 ? 'member' : 'members'}
                        {room.isJoined && (
                          <>
                            <span className="text-muted-foreground/50">·</span>
                            <Check className="h-3 w-3 text-primary" />
                            <span className="text-primary">Joined</span>
                          </>
                        )}
                      </span>
                    </div>

                    {room.isJoined ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-9 shrink-0 rounded-full bg-muted px-4 text-xs font-bold text-foreground transition duration-150 hover:bg-muted active:scale-95"
                        onClick={(event) => handleOpenRoom(room.id, event)}
                      >
                        Open
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className="h-9 shrink-0 rounded-full px-4 text-xs font-bold transition duration-150 active:scale-95"
                        onClick={(event) => handleJoinRoom(room.id, event)}
                        disabled={joiningRoomId === room.id || isOffline}
                      >
                        {joiningRoomId === room.id ? (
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
            <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-destructive/10 px-4 py-3 text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <p className="text-xs font-semibold">
                Unable to refresh communities. Your saved rooms are still available.
              </p>
            </div>
          )}
        </div>
      </main>
    </Layout>
  );
};

export default Topics;
