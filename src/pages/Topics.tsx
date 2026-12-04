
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
  Sparkles,
  ArrowRight,
  RefreshCw,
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
  const n = (name || "").trim().toLowerCase();
  if (n === "reel review zone") return "Trending News";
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
          .filter((r: TopicRoomType) => !REMOVED_ROOM_IDS.has(r.id))
          .map((r: TopicRoomType) => ({
            ...r,
            name: normalizeTopicRoomName(r.name),
          }));

        topicsStore.lastFetchTime = parsed.timestamp || 0;
      }
    }
  } catch (e) {
    console.debug("[Topics] localStorage hydration failed:", e);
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
  } catch (e) {
    console.debug("[Topics] Failed to cache topics:", e);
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
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      loadRooms(true);
    };

    const handleOffline = () => setIsOffline(true);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true;

      const now = Date.now();
      const timeSinceLastFetch = now - topicsStore.lastFetchTime;
      const isCacheStale =
        timeSinceLastFetch > TOPICS_MIN_REFRESH_INTERVAL_MS;

      if (hasCachedData && !isCacheStale) {
        setLoading(false);
        return;
      }

      loadRooms(hasCachedData);
    }

    if (user?.id) {
      const channel = supabase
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

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [user?.id, hasCachedData]);

  const loadRooms = async (silent = false) => {
    try {
      if (!silent && !hasCachedData) {
        setLoading(true);
      }

      setError(null);

      const { data, error } = await supabase
        .from("topic_rooms")
        .select("*");

      if (error) {
        console.error("Error fetching rooms:", error);
        throw error;
      }

      const roomsWithCounts = await Promise.all(
        (data || []).map(async (room) => {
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
          };
        })
      );

      const normalizedRooms = roomsWithCounts.map(
        (r: TopicRoomType) => ({
          ...r,
          name: normalizeTopicRoomName(r.name),
        })
      );

      setRooms(normalizedRooms);
      saveTopicsToCache(normalizedRooms);
      setDataLoaded(true);
    } catch (err) {
      console.error("Error loading rooms:", err);

      if (!silent) {
        const nextError =
          err instanceof Error
            ? err
            : new Error("Failed to load rooms");

        setError(nextError);

        toast({
          title: "Error",
          description: "Failed to load topic rooms",
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleJoinRoom = async (
    roomId: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();

    if (!user?.id) {
      toast({
        title: "Authentication Required",
        description: "Please log in to join topic rooms",
        variant: "destructive",
      });
      return;
    }

    setJoiningRoomId(roomId);

    try {
      const { error } = await supabase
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

      if (error) throw error;

      setRooms((prev) => {
        const updated = prev.map((room) =>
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
        title: "Success! 🎉",
        description: "You've successfully joined the topic room!",
      });

      setTimeout(() => {
        navigate(`/topic-room/${roomId}`);
      }, 500);
    } catch (error: any) {
      console.error("Error joining room:", error);

      toast({
        title: "Error",
        description:
          error.message ||
          "Failed to join room. Please try again.",
        variant: "destructive",
      });
    } finally {
      setJoiningRoomId(null);
    }
  };

  const handleOpenRoom = (
    roomId: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    navigate(`/topic-room/${roomId}`);
  };

  const visibleRooms = rooms.filter(
    (room) => !REMOVED_ROOM_IDS.has(room.id)
  );

  return (
    <Layout>
      <main className="relative isolate min-h-full w-full overflow-x-hidden pb-28">
        {/* Ambient background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -z-10 h-72 w-72 -translate-x-1/2 rounded-full bg-primary/10 blur-3xl sm:h-96 sm:w-96"
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[-5rem] top-[30rem] -z-10 h-64 w-64 rounded-full bg-primary/[0.06] blur-3xl"
        />

        <div className="mx-auto w-full max-w-none space-y-6 px-3 pb-8 pt-3 sm:space-y-8 sm:px-5 sm:pt-5 lg:px-8">
          <div className="mx-auto w-full max-w-7xl space-y-6 sm:space-y-8">
            {/* Native page header */}
            <header className="relative overflow-hidden rounded-[1.8rem] border border-border/60 bg-card/85 p-5 shadow-sm backdrop-blur-2xl sm:rounded-[2.2rem] sm:p-7 lg:p-9">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-primary/10 blur-3xl"
              />

              <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-primary/10 px-3.5 py-2 text-xs font-bold text-primary sm:text-sm">
                    <Sparkles className="h-4 w-4" />
                    Find your people
                  </div>

                  <h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl lg:text-5xl">
                    Topic Rooms
                  </h1>

                  <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base lg:text-lg">
                    Discover communities, share your interests, and join
                    conversations that matter to you.
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  {isOffline ? (
                    <div
                      role="status"
                      className="flex items-center gap-2 rounded-2xl bg-muted/80 px-4 py-3 text-xs font-bold text-muted-foreground sm:text-sm"
                    >
                      <WifiOff className="h-4 w-4" />
                      Offline mode
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 rounded-2xl bg-primary/10 px-4 py-3 text-xs font-bold text-primary sm:text-sm">
                      <span className="h-2 w-2 rounded-full bg-primary" />
                      Community hub
                    </div>
                  )}
                </div>
              </div>

              <div className="relative mt-6 grid grid-cols-2 gap-3 sm:max-w-md">
                <div className="rounded-2xl bg-muted/55 p-3.5 sm:p-4">
                  <div className="flex items-center gap-2 text-primary">
                    <Compass className="h-4 w-4" />
                    <span className="text-[10px] font-extrabold uppercase tracking-wider sm:text-xs">
                      Discover
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-foreground sm:text-base">
                    Find communities
                  </p>
                </div>

                <div className="rounded-2xl bg-muted/55 p-3.5 sm:p-4">
                  <div className="flex items-center gap-2 text-primary">
                    <MessageCircle className="h-4 w-4" />
                    <span className="text-[10px] font-extrabold uppercase tracking-wider sm:text-xs">
                      Connect
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-foreground sm:text-base">
                    Join discussions
                  </p>
                </div>
              </div>
            </header>

            {/* Section heading */}
            <section aria-labelledby="hot-topics-title">
              <div className="mb-4 flex items-center justify-between gap-3 px-1 sm:mb-5">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-orange-500/10 text-orange-500 sm:h-12 sm:w-12">
                    <Flame className="h-5 w-5 sm:h-6 sm:w-6" />
                  </div>

                  <div className="min-w-0">
                    <h2
                      id="hot-topics-title"
                      className="text-lg font-extrabold tracking-tight text-foreground sm:text-2xl"
                    >
                      Hot Topic Rooms
                    </h2>
                    <p className="text-xs font-medium text-muted-foreground sm:text-sm">
                      Explore conversations happening now
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => loadRooms(false)}
                  disabled={loading || refreshing}
                  aria-label="Refresh topic rooms"
                  className="h-10 w-10 shrink-0 rounded-2xl bg-muted/70 text-foreground hover:bg-muted"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${
                      loading ? "animate-spin" : ""
                    }`}
                  />
                </Button>
              </div>

              {loading && !isOffline ? (
                <div className="rounded-[1.8rem] border border-border/60 bg-card/75 p-4 shadow-sm backdrop-blur-xl sm:rounded-[2rem] sm:p-6">
                  <ListSkeleton itemType="topic" count={4} />
                </div>
              ) : visibleRooms.length === 0 ? (
                <div className="flex flex-col items-center rounded-[1.8rem] border border-border/60 bg-card/80 px-6 py-14 text-center shadow-sm backdrop-blur-2xl sm:rounded-[2rem] sm:py-16">
                  <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-[1.7rem] bg-primary/10 text-primary">
                    {isOffline ? (
                      <WifiOff className="h-8 w-8" />
                    ) : (
                      <MessageCircle className="h-8 w-8" />
                    )}
                  </div>

                  <h3 className="text-lg font-extrabold text-foreground sm:text-xl">
                    {isOffline
                      ? "No saved rooms available"
                      : "No topic rooms yet"}
                  </h3>

                  <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
                    {isOffline
                      ? "Connect to the internet to discover available communities."
                      : "There are no rooms to explore right now. Check back soon."}
                  </p>

                  {!isOffline && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => loadRooms(false)}
                      className="mt-5 h-11 rounded-full px-6 font-bold"
                    >
                      <RefreshCw className="mr-2 h-4 w-4" />
                      Try again
                    </Button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
                  {visibleRooms.map((room, index) => (
                    <article
                      key={room.id}
                      className="group relative flex min-h-[190px] flex-col overflow-hidden rounded-[1.7rem] border border-border/60 bg-card/85 p-4 shadow-sm backdrop-blur-xl transition-all duration-200 hover:border-primary/25 hover:shadow-lg hover:shadow-primary/[0.06] active:scale-[0.99] motion-reduce:transition-none sm:min-h-[205px] sm:rounded-[2rem] sm:p-5"
                      style={{
                        animationDelay: `${Math.min(index * 45, 300)}ms`,
                      }}
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-primary/[0.055] blur-2xl transition-colors group-hover:bg-primary/10"
                      />

                      <div className="relative flex flex-1 items-start gap-3.5">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[1.15rem] bg-primary/10 text-primary transition-colors group-hover:bg-primary/15 sm:h-14 sm:w-14 sm:rounded-2xl">
                          <MessageCircle className="h-5 w-5 sm:h-6 sm:w-6" />
                        </div>

                        <div className="min-w-0 flex-1 pt-0.5">
                          <h3 className="line-clamp-2 text-base font-extrabold leading-snug text-foreground sm:text-lg">
                            {normalizeTopicRoomName(room.name)}
                          </h3>

                          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                            {room.description || "Join the discussion"}
                          </p>
                        </div>
                      </div>

                      <div className="relative mt-4 flex items-center justify-between gap-2 border-t border-border/50 pt-3.5">
                        <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-muted-foreground">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-muted/80">
                            <Users className="h-4 w-4" />
                          </div>

                          <span className="truncate">
                            {room.participant_count || 0}{" "}
                            {(room.participant_count || 0) === 1
                              ? "member"
                              : "members"}
                          </span>
                        </div>

                        {room.isJoined ? (
                          <Button
                            type="button"
                            onClick={(e) => handleOpenRoom(room.id, e)}
                            className="h-10 shrink-0 rounded-full bg-primary/10 px-4 font-extrabold text-primary shadow-none hover:bg-primary/15 active:scale-95 sm:px-5"
                          >
                            <Check className="mr-1.5 h-4 w-4" />
                            Open room
                            <ArrowRight className="ml-1.5 h-4 w-4" />
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            onClick={(e) => handleJoinRoom(room.id, e)}
                            disabled={joiningRoomId === room.id}
                            className="h-10 shrink-0 rounded-full px-5 font-extrabold shadow-sm shadow-primary/15 active:scale-95"
                          >
                            {joiningRoomId === room.id ? (
                              <>
                                <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                                Joining
                              </>
                            ) : (
                              <>
                                Join
                                <ArrowRight className="ml-1.5 h-4 w-4" />
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </Layout>
  );
};

export default Topics;
