
import React, { useEffect, useState, useRef } from "react";
import Layout from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import {
  MessageCircle,
  Users,
  Flame,
  WifiOff,
  RefreshCw,
  ArrowUpRight,
  Check,
  Compass,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { ListSkeleton } from "@/components/SkeletonLoaders";

const TOPICS_CACHE_KEY = "wizchat_topics_cache";
const REMOVED_ROOM_IDS = new Set([
  "69af114b-3419-45ac-9bc3-0d40c2f7b080",
  "cb2fe813-3372-4be0-b2d7-432d69d7bd5b",
]);
const TOPICS_MIN_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

const normalizeTopicRoomName = (name: string) => {
  const normalized = (name || "").trim().toLowerCase();

  if (normalized === "reel review zone") {
    return "Trending News";
  }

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

// Restore cached topics immediately when the module loads.
(() => {
  if (topicsStore.isInitialized) return;

  try {
    if (typeof localStorage !== "undefined") {
      const cached = localStorage.getItem(TOPICS_CACHE_KEY);

      if (cached) {
        const parsed = JSON.parse(cached);

        if (parsed?.data && Array.isArray(parsed.data)) {
          topicsStore.rooms = parsed.data
            .filter(
              (room: TopicRoomType) => !REMOVED_ROOM_IDS.has(room.id)
            )
            .map((room: TopicRoomType) => ({
              ...room,
              name: normalizeTopicRoomName(room.name),
            }));

          topicsStore.lastFetchTime = parsed.timestamp || 0;
        }
      }
    }
  } catch (error) {
    console.debug("[Topics] Cache hydration failed:", error);
  }

  topicsStore.isInitialized = true;
})();

const saveTopicsToCache = (rooms: TopicRoomType[]) => {
  topicsStore.rooms = rooms;
  topicsStore.lastFetchTime = Date.now();

  try {
    localStorage.setItem(
      TOPICS_CACHE_KEY,
      JSON.stringify({
        data: rooms,
        timestamp: topicsStore.lastFetchTime,
      })
    );
  } catch (error) {
    console.debug("[Topics] Failed to save cache:", error);
  }
};

const Topics = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const hasCachedData = topicsStore.rooms.length > 0;

  const [rooms, setRooms] = useState<TopicRoomType[]>(topicsStore.rooms);
  const [loading, setLoading] = useState(!hasCachedData);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [dataLoaded, setDataLoaded] = useState(hasCachedData);
  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== "undefined" && !navigator.onLine
  );

  const hasLoadedRef = useRef(false);

  const loadRooms = async (silent = false) => {
    try {
      if (!silent && rooms.length === 0) {
        setLoading(true);
      }

      setError(null);

      const { data, error: fetchError } = await supabase
        .from("topic_rooms")
        .select("*");

      if (fetchError) {
        throw fetchError;
      }

      const roomsWithCounts = await Promise.all(
        (data || [])
          .filter((room) => !REMOVED_ROOM_IDS.has(room.id))
          .map(async (room) => {
            const { count } = await supabase
              .from("room_participants")
              .select("*", { count: "exact", head: true })
              .eq("room_id", room.id);

            let isJoined = false;

            if (user?.id) {
              const { data: participant } = await supabase
                .from("room_participants")
                .select("id")
                .eq("room_id", room.id)
                .eq("user_id", user.id)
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
      console.error("[Topics] Error loading rooms:", err);

      if (!silent) {
        const loadError =
          err instanceof Error
            ? err
            : new Error("Failed to load topic rooms");

        setError(loadError);

        toast({
          title: "Couldn't load topic rooms",
          description: "Please check your connection and try again.",
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  // Network status.
  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      loadRooms(true);
    };

    const handleOffline = () => {
      setIsOffline(true);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [user?.id]);

  // Initial loading and realtime participant updates.
  useEffect(() => {
    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true;

      const timeSinceLastFetch =
        Date.now() - topicsStore.lastFetchTime;

      const isCacheStale =
        timeSinceLastFetch > TOPICS_MIN_REFRESH_INTERVAL_MS;

      if (hasCachedData && !isCacheStale) {
        setLoading(false);
      } else {
        loadRooms(hasCachedData);
      }
    }

    let channel: ReturnType<typeof supabase.channel> | null = null;

    if (user?.id) {
      channel = supabase
        .channel("room_participants_changes")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "room_participants",
          },
          () => {
            loadRooms(true);
          }
        )
        .subscribe();
    }

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [user?.id, hasCachedData]);

  const handleRefresh = async () => {
    if (isOffline || refreshing) return;

    setRefreshing(true);

    try {
      await loadRooms(true);
    } finally {
      setRefreshing(false);
    }
  };

  const handleJoinRoom = async (
    roomId: string,
    event: React.MouseEvent
  ) => {
    event.stopPropagation();

    if (!user?.id) {
      toast({
        title: "Sign in required",
        description: "Please log in to join topic rooms.",
        variant: "destructive",
      });
      return;
    }

    setJoiningRoomId(roomId);

    try {
      const { error: joinError } = await supabase
        .from("room_participants")
        .upsert(
          {
            room_id: roomId,
            user_id: user.id,
            joined_at: new Date().toISOString(),
          },
          {
            onConflict: "room_id,user_id",
            ignoreDuplicates: true,
          }
        );

      if (joinError) throw joinError;

      setRooms((previousRooms) => {
        const updatedRooms = previousRooms.map((room) =>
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

        saveTopicsToCache(updatedRooms);
        return updatedRooms;
      });

      toast({
        title: "You're in!",
        description: "You've successfully joined this topic room.",
      });

      setTimeout(() => {
        navigate(`/topic-room/${roomId}`);
      }, 350);
    } catch (joinError: any) {
      console.error("[Topics] Error joining room:", joinError);

      toast({
        title: "Couldn't join room",
        description:
          joinError?.message || "Please try again.",
        variant: "destructive",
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

  const visibleRooms = rooms.filter(
    (room) => !REMOVED_ROOM_IDS.has(room.id)
  );

  const totalMembers = visibleRooms.reduce(
    (total, room) => total + (room.participant_count || 0),
    0
  );

  const joinedRooms = visibleRooms.filter(
    (room) => room.isJoined
  ).length;

  return (
    <Layout>
      <main className="min-h-[100dvh] w-full overflow-x-hidden bg-background pb-24">
        <div className="w-full px-3 pb-8 pt-3 sm:px-5 sm:pt-5 lg:px-7 lg:pt-6">

          {/* Native page header */}
          <header className="mb-5 flex items-center justify-between gap-3 sm:mb-7">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm sm:h-12 sm:w-12">
                <Compass className="h-5 w-5 sm:h-6 sm:w-6" />
              </div>

              <div className="min-w-0">
                <h1 className="text-[22px] font-extrabold leading-tight tracking-tight text-foreground sm:text-2xl">
                  Topics
                </h1>
                <p className="mt-0.5 text-[13px] font-medium text-muted-foreground sm:text-sm">
                  Find your community
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {isOffline && (
                <div
                  role="status"
                  className="flex h-10 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-semibold text-muted-foreground"
                >
                  <WifiOff className="h-4 w-4" />
                  Offline
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={handleRefresh}
                disabled={isOffline || refreshing}
                aria-label="Refresh topic rooms"
                className="h-10 w-10 rounded-full border-border/70 bg-card shadow-sm active:scale-95"
              >
                <RefreshCw
                  className={`h-[18px] w-[18px] ${
                    refreshing ? "animate-spin" : ""
                  }`}
                />
              </Button>
            </div>
          </header>

          {/* Compact community overview */}
          <section className="mb-7 grid grid-cols-2 gap-3 sm:mb-8 sm:gap-4">
            <div className="flex min-h-[82px] items-center gap-3 rounded-2xl border border-border/60 bg-card px-3.5 py-3 shadow-sm sm:min-h-[94px] sm:px-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:h-11 sm:w-11">
                <MessageCircle className="h-5 w-5" />
              </div>

              <div className="min-w-0">
                <p className="text-xl font-extrabold leading-tight tabular-nums text-foreground sm:text-2xl">
                  {visibleRooms.length}
                </p>
                <p className="mt-1 truncate text-xs font-semibold text-muted-foreground sm:text-sm">
                  Topic rooms
                </p>
              </div>
            </div>

            <div className="flex min-h-[82px] items-center gap-3 rounded-2xl border border-border/60 bg-card px-3.5 py-3 shadow-sm sm:min-h-[94px] sm:px-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/10 text-orange-500 sm:h-11 sm:w-11">
                <Users className="h-5 w-5" />
              </div>

              <div className="min-w-0">
                <p className="text-xl font-extrabold leading-tight tabular-nums text-foreground sm:text-2xl">
                  {totalMembers.toLocaleString()}
                </p>
                <p className="mt-1 truncate text-xs font-semibold text-muted-foreground sm:text-sm">
                  Community members
                </p>
              </div>
            </div>
          </section>

          {/* Room list */}
          <section aria-labelledby="topic-rooms-heading">
            <div className="mb-4 flex items-center justify-between gap-3 px-0.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <Flame className="h-5 w-5 shrink-0 text-orange-500" />

                <div className="min-w-0">
                  <h2
                    id="topic-rooms-heading"
                    className="text-lg font-extrabold tracking-tight text-foreground sm:text-xl"
                  >
                    Discover rooms
                  </h2>
                  <p className="mt-0.5 text-xs font-medium text-muted-foreground sm:text-sm">
                    Conversations worth joining
                  </p>
                </div>
              </div>

              {joinedRooms > 0 && (
                <div className="shrink-0 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary">
                  {joinedRooms} joined
                </div>
              )}
            </div>

            {loading && !isOffline ? (
              <div className="rounded-2xl border border-border/50 bg-card p-3 sm:p-5">
                <ListSkeleton itemType="topic" count={5} />
              </div>
            ) : visibleRooms.length === 0 ? (
              <div className="flex min-h-[260px] flex-col items-center justify-center rounded-3xl border border-border/60 bg-card px-6 py-10 text-center shadow-sm sm:min-h-[320px]">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                  {isOffline ? (
                    <WifiOff className="h-7 w-7" />
                  ) : (
                    <MessageCircle className="h-7 w-7" />
                  )}
                </div>

                <h3 className="text-base font-bold text-foreground">
                  {isOffline
                    ? "You're offline"
                    : error
                      ? "Couldn't load rooms"
                      : "No topic rooms yet"}
                </h3>

                <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
                  {isOffline
                    ? "Your saved topic rooms will appear here when available. Connect to the internet to discover more."
                    : error
                      ? "Something went wrong while loading the rooms. Try again."
                      : "There aren't any topic rooms available right now. Check back soon."}
                </p>

                {!isOffline && (
                  <Button
                    type="button"
                    onClick={handleRefresh}
                    disabled={refreshing}
                    className="mt-5 h-11 rounded-full px-6 font-bold active:scale-95"
                  >
                    <RefreshCw
                      className={`mr-2 h-4 w-4 ${
                        refreshing ? "animate-spin" : ""
                      }`}
                    />
                    Try again
                  </Button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3.5 xl:grid-cols-3">
                {visibleRooms.map((room) => (
                  <article
                    key={room.id}
                    className="group flex min-w-0 flex-col justify-between rounded-[22px] border border-border/60 bg-card p-3.5 shadow-sm transition-colors duration-200 hover:border-primary/30 active:bg-muted/40 sm:p-4"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[17px] bg-primary/10 text-primary sm:h-[50px] sm:w-[50px]">
                        <MessageCircle className="h-[21px] w-[21px] stroke-[2.2]" />
                      </div>

                      <div className="min-w-0 flex-1 pt-0.5">
                        <h3 className="truncate text-[15px] font-extrabold leading-snug text-foreground sm:text-base">
                          {normalizeTopicRoomName(room.name)}
                        </h3>

                        <p className="mt-1 line-clamp-2 text-[13px] leading-[1.45rem] text-muted-foreground sm:text-sm">
                          {room.description || "Join the discussion."}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/50 pt-3">
                      <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <Users className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {(room.participant_count || 0).toLocaleString()}{" "}
                          {(room.participant_count || 0) === 1
                            ? "member"
                            : "members"}
                        </span>
                      </div>

                      {room.isJoined ? (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={(event) =>
                            handleOpenRoom(room.id, event)
                          }
                          className="h-9 shrink-0 rounded-xl px-3.5 text-xs font-bold shadow-none active:scale-95 sm:h-10 sm:px-4 sm:text-sm"
                        >
                          <Check className="mr-1.5 h-4 w-4" />
                          Open room
                          <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          onClick={(event) =>
                            handleJoinRoom(room.id, event)
                          }
                          disabled={
                            joiningRoomId === room.id || isOffline
                          }
                          className="h-9 shrink-0 rounded-xl px-4 text-xs font-bold shadow-none active:scale-95 sm:h-10 sm:px-5 sm:text-sm"
                        >
                          {joiningRoomId === room.id
                            ? "Joining..."
                            : "Join room"}
                        </Button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Offline notice when cached rooms are available */}
          {isOffline && visibleRooms.length > 0 && (
            <div className="mt-5 flex items-center gap-2.5 rounded-2xl border border-border/60 bg-muted/50 px-4 py-3">
              <WifiOff className="h-4 w-4 shrink-0 text-muted-foreground" />
              <p className="text-xs font-medium leading-relaxed text-muted-foreground sm:text-sm">
                You're viewing saved topic rooms. Reconnect to refresh
                memberships and join new rooms.
              </p>
            </div>
          )}
        </div>
      </main>
    </Layout>
  );
};

export default Topics;
