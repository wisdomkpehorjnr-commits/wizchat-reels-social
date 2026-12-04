
import React, { useEffect, useState, useRef, useCallback } from 'react';
import Layout from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { MessageCircle, Users, Flame, WifiOff, Search, Sparkles, Loader2, X } from 'lucide-react';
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

  const visibleRooms = rooms.filter((room) => {
    if (REMOVED_ROOM_IDS.has(room.id)) return false;

    const term = searchTerm.trim().toLowerCase();

    if (!term) return true;

    return (
      room.name.toLowerCase().includes(term) ||
      (room.description || '').toLowerCase().includes(term)
    );
  });

  return (
    <Layout>
      <main className="min-h-[100dvh] w-full bg-background pb-24">
        <div className="mx-0 w-full max-w-none px-3 pt-3 sm:px-5 sm:pt-5 md:px-6 lg:px-8 lg:pt-6 xl:px-10 2xl:px-12">

          {/* Compact native-style header */}
          <header className="mb-4 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10">
                <MessageCircle className="h-5 w-5 text-primary" />
              </div>

              <div className="min-w-0">
                <h1 className="text-xl font-extrabold tracking-tight text-foreground">
                  Topics
                </h1>
                <p className="text-xs text-muted-foreground">
                  Find your community
                </p>
              </div>
            </div>

            {isOffline && (
              <div className="flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-3 py-2 text-[11px] font-semibold text-muted-foreground">
                <WifiOff className="h-3.5 w-3.5" />
                Offline
              </div>
            )}
          </header>

          {/* Short introduction */}
          <section className="mb-4 rounded-2xl border border-primary/15 bg-primary/[0.07] p-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              <span className="text-xs font-bold text-primary">
                Find your people
              </span>
            </div>

            <p className="mt-2 text-sm leading-relaxed text-foreground/80">
              Join conversations, meet people and explore communities
              built around the things you love.
            </p>
          </section>

          {/* Search */}
          <div className="relative mb-5">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search topic rooms"
              aria-label="Search topic rooms"
              className="h-11 w-full rounded-full border border-border/50 bg-muted/60 pl-10 pr-10 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
            />

            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-background"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Section title */}
          <div className="mb-3 flex items-center gap-2 px-1">
            <Flame className="h-5 w-5 text-orange-500" />
            <h2 className="text-base font-bold text-foreground">
              Discover communities
            </h2>

            <span className="ml-auto text-xs font-medium text-muted-foreground">
              {visibleRooms.length} rooms
            </span>
          </div>

          {/* Loading state */}
          {loading && !dataLoaded ? (
            <div className="rounded-2xl border border-border/50 bg-card p-4">
              <ListSkeleton itemType="topic" count={4} />
            </div>
          ) : visibleRooms.length === 0 ? (
            <div className="flex min-h-[42vh] flex-col items-center justify-center rounded-2xl border border-border/50 bg-card px-6 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                {isOffline ? (
                  <WifiOff className="h-7 w-7 text-primary" />
                ) : (
                  <MessageCircle className="h-7 w-7 text-primary" />
                )}
              </div>

              <h3 className="text-base font-bold text-foreground">
                {searchTerm
                  ? 'No matching rooms'
                  : isOffline
                    ? 'No saved topic rooms'
                    : 'No topic rooms yet'}
              </h3>

              <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
                {searchTerm
                  ? 'Try another search term.'
                  : isOffline
                    ? 'Connect to the internet to discover communities.'
                    : 'Check back soon for new communities.'}
              </p>

              {searchTerm && (
                <Button
                  variant="ghost"
                  className="mt-3 rounded-full text-primary"
                  onClick={() => setSearchTerm('')}
                >
                  Clear search
                </Button>
              )}

              {!searchTerm && isOffline && (
                <Button
                  variant="outline"
                  className="mt-4 rounded-full"
                  onClick={() => navigate('/')}
                >
                  Back to Home
                </Button>
              )}
            </div>
          ) : (
            <section className="w-full overflow-hidden rounded-2xl border border-border/50 bg-card">
              {visibleRooms.map((room, index) => (
                <article
                  key={room.id}
                  className={`flex items-center gap-3 px-3 py-4 transition-colors active:bg-muted/50 sm:px-4 md:gap-4 md:px-5 md:py-5 lg:px-6 ${
                    index !== visibleRooms.length - 1
                      ? 'border-b border-border/40'
                      : ''
                  }`}
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 md:h-14 md:w-14">
                    <MessageCircle className="h-5 w-5 text-primary md:h-6 md:w-6" />
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(`/topic-room/${room.id}`)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <h3 className="truncate text-sm font-bold text-foreground md:text-base">
                      {normalizeTopicRoomName(room.name)}
                    </h3>

                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground md:text-sm">
                      {room.description || 'Join the discussion'}
                    </p>

                    <span className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground md:text-xs">
                      <Users className="h-3.5 w-3.5" />
                      {room.participant_count || 0}{' '}
                      {(room.participant_count || 0) === 1
                        ? 'member'
                        : 'members'}
                    </span>
                  </button>

                  {room.isJoined ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-9 shrink-0 rounded-full px-4 text-xs font-bold md:h-10 md:px-5 md:text-sm"
                      onClick={(event) => handleOpenRoom(room.id, event)}
                    >
                      Open
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      className="h-9 shrink-0 rounded-full px-4 text-xs font-bold md:h-10 md:px-5 md:text-sm"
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
              ))}
            </section>
          )}

          {error && (
            <p className="mt-3 px-2 text-center text-xs text-destructive">
              Unable to refresh communities. Your saved rooms are still available.
            </p>
          )}
        </div>
      </main>
    </Layout>
  );
};

export default Topics;
