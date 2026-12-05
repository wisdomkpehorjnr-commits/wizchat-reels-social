import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Search,
  UserPlus,
  MoreHorizontal,
  MessageCircle,
  Camera,
  Flame,
  Check,
  X,
  Users,
  ChevronRight,
  UserCheck,
  UserMinus,
} from "lucide-react";
import Layout from "@/components/Layout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";

export interface FriendRecord {
  id: string;
  relationId?: string;
  relationTable?: "friends" | "friendships" | "friend_requests";
  userId: string;
  displayName: string;
  username: string;
  avatarUrl?: string | null;
  isOnline?: boolean;
  lastSeen?: string | null;
  streakCount?: number;
  statusNote?: string | null;
  createdAt?: string;
}

const SNAP_SPRING = {
  type: "spring" as const,
  stiffness: 480,
  damping: 34,
  mass: 0.8,
};

function getInitials(name: string): string {
  const parts = (name || "U").trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "U";
}

function formatRelativeShort(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const parsed = new Date(dateStr).getTime();
  if (Number.isNaN(parsed)) return null;
  const diffSec = Math.max(0, Math.floor((Date.now() - parsed) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  return `${Math.floor(diffDay / 7)}w`;
}

/**
 * Snapchat-style avatar:
 * - Online / active friends get a primary-themed ring around the circle
 * - Clean circular portrait or theme-matched initials
 */
function SnapAvatar({
  name,
  username,
  avatarUrl,
  isOnline,
  size = "md",
  onClick,
}: {
  name: string;
  username: string;
  avatarUrl?: string | null;
  isOnline?: boolean;
  size?: "sm" | "md" | "lg";
  onClick?: (e: React.MouseEvent) => void;
}) {
  const sizeClass =
    size === "sm"
      ? "h-11 w-11 text-xs"
      : size === "lg"
      ? "h-16 w-16 text-base"
      : "h-12 w-12 sm:h-13 sm:w-13 text-sm";

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.92 }}
      transition={SNAP_SPRING}
      onClick={onClick}
      aria-label={`Open ${name}'s profile`}
      className={`
        relative shrink-0 rounded-full select-none
        focus:outline-none focus-visible:ring-2 focus-visible:ring-ring
        ${sizeClass}
        ${
          isOnline
            ? "p-[2px] bg-primary"
            : "p-[1.5px] bg-border"
        }
      `}
    >
      <div className="h-full w-full rounded-full overflow-hidden bg-muted text-foreground flex items-center justify-center">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={name || username}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="font-extrabold tracking-tight text-foreground">
            {getInitials(name || username)}
          </span>
        )}
      </div>

      {isOnline && (
        <span
          aria-label="Online"
          className="
            absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full
            bg-primary ring-2 ring-background
          "
        />
      )}
    </motion.button>
  );
}

/**
 * Snapchat-style status icon & label under each friend's name:
 * - Solid primary square = New / Active right now
 * - Outlined primary/muted square = Friend / Connected
 */
function SnapStatusLine({ friend }: { friend: FriendRecord }) {
  const relTime = formatRelativeShort(friend.lastSeen || friend.createdAt);

  if (friend.isOnline) {
    return (
      <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
        <span className="h-2.5 w-2.5 rounded-[2.5px] bg-primary shrink-0" />
        <span className="text-[12.5px] font-bold text-primary truncate">
          Online now
        </span>
        {friend.statusNote && (
          <span className="text-[12px] text-muted-foreground truncate">
            • {friend.statusNote}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
      <span className="h-2.5 w-2.5 rounded-[2.5px] border-[1.75px] border-muted-foreground/70 shrink-0" />
      <span className="text-[12.5px] font-medium text-muted-foreground truncate">
        {friend.statusNote || `@${friend.username}`}
      </span>
      {relTime && (
        <span className="text-[11.5px] text-muted-foreground/80 shrink-0">
          • {relTime}
        </span>
      )}
    </div>
  );
}

export default function Friends() {
  const navigate = useNavigate();
  const { user } = useAuth() as { user?: { id?: string } | null };
  const { toast } = useToast();

  const currentUserId = user?.id ?? null;

  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRecord[]>([]);
  const [suggestions, setSuggestions] = useState<FriendRecord[]>([]);
  const [sentRequestIds, setSentRequestIds] = useState<Record<string, string>>({});
  const [activeTable, setActiveTable] = useState<"friends" | "friendships">("friends");
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isSearchFocused, setIsSearchFocused] = useState<boolean>(false);
  const [selectedFriend, setSelectedFriend] = useState<FriendRecord | null>(null);

  const loadFriendsData = useCallback(async () => {
    if (!currentUserId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const acceptedPartnerIds = new Set<string>();
      const requestSenderIds = new Set<string>();
      const pendingSentMap: Record<string, string> = {};
      const relationMeta = new Map<
        string,
        {
          id: string;
          table: "friends" | "friendships" | "friend_requests";
          created_at?: string;
        }
      >();

      let detectedTable: "friends" | "friendships" = "friends";

      const { data: friendsRows, error: friendsErr } = await (supabase as any)
        .from("friends")
        .select("*")
        .or(`user_id.eq.${currentUserId},friend_id.eq.${currentUserId}`);

      if (!friendsErr && Array.isArray(friendsRows)) {
        detectedTable = "friends";
        for (const row of friendsRows) {
          const isRequester = row.user_id === currentUserId;
          const partnerId = isRequester ? row.friend_id : row.user_id;
          if (!partnerId || partnerId === currentUserId) continue;

          const status = (row.status || "accepted").toLowerCase();
          if (status === "accepted" || status === "friends") {
            acceptedPartnerIds.add(partnerId);
            relationMeta.set(partnerId, {
              id: row.id,
              table: "friends",
              created_at: row.created_at,
            });
          } else if (status === "pending") {
            if (isRequester) {
              pendingSentMap[partnerId] = row.id;
            } else {
              requestSenderIds.add(partnerId);
              relationMeta.set(partnerId, {
                id: row.id,
                table: "friends",
                created_at: row.created_at,
              });
            }
          }
        }
      } else {
        const { data: friendshipRows, error: friendshipErr } = await (supabase as any)
          .from("friendships")
          .select("*")
          .or(`user_id.eq.${currentUserId},friend_id.eq.${currentUserId}`);

        if (!friendshipErr && Array.isArray(friendshipRows)) {
          detectedTable = "friendships";
          for (const row of friendshipRows) {
            const isRequester = row.user_id === currentUserId;
            const partnerId = isRequester ? row.friend_id : row.user_id;
            if (!partnerId || partnerId === currentUserId) continue;

            const status = (row.status || "accepted").toLowerCase();
            if (status === "accepted") {
              acceptedPartnerIds.add(partnerId);
              relationMeta.set(partnerId, {
                id: row.id,
                table: "friendships",
                created_at: row.created_at,
              });
            } else if (status === "pending") {
              if (isRequester) {
                pendingSentMap[partnerId] = row.id;
              } else {
                requestSenderIds.add(partnerId);
                relationMeta.set(partnerId, {
                  id: row.id,
                  table: "friendships",
                  created_at: row.created_at,
                });
              }
            }
          }
        }
      }

      const { data: reqRows, error: reqErr } = await (supabase as any)
        .from("friend_requests")
        .select("*")
        .or(`sender_id.eq.${currentUserId},receiver_id.eq.${currentUserId}`);

      if (!reqErr && Array.isArray(reqRows)) {
        for (const req of reqRows) {
          const status = (req.status || "pending").toLowerCase();
          if (status !== "pending") continue;

          if (req.sender_id === currentUserId && req.receiver_id) {
            pendingSentMap[req.receiver_id] = req.id;
          } else if (req.receiver_id === currentUserId && req.sender_id) {
            if (!acceptedPartnerIds.has(req.sender_id)) {
              requestSenderIds.add(req.sender_id);
              relationMeta.set(req.sender_id, {
                id: req.id,
                table: "friend_requests",
                created_at: req.created_at,
              });
            }
          }
        }
      }

      setActiveTable(detectedTable);
      setSentRequestIds(pendingSentMap);

      const { data: profiles, error: profilesErr } = await (supabase as any)
        .from("profiles")
        .select("*")
        .limit(250);

      if (profilesErr) throw profilesErr;

      const acceptedList: FriendRecord[] = [];
      const requestList: FriendRecord[] = [];
      const suggestionList: FriendRecord[] = [];

      for (const p of profiles ?? []) {
        const uid = p.user_id || p.id;
        if (!uid || uid === currentUserId) continue;

        const displayName =
          p.full_name || p.display_name || p.name || p.username || "WizChat User";
        const username = p.username || p.handle || "user";
        const meta = relationMeta.get(uid);

        const baseRecord: FriendRecord = {
          id: meta?.id || uid,
          relationId: meta?.id,
          relationTable: meta?.table || detectedTable,
          userId: uid,
          displayName,
          username,
          avatarUrl: p.avatar_url || p.profile_picture || p.photo_url || null,
          isOnline: Boolean(p.is_online),
          lastSeen: p.last_seen || null,
          streakCount: typeof p.streak_count === "number" ? p.streak_count : 0,
          statusNote: p.bio || p.status_text || null,
          createdAt: meta?.created_at || p.created_at,
        };

        if (acceptedPartnerIds.has(uid)) {
          acceptedList.push(baseRecord);
        } else if (requestSenderIds.has(uid)) {
          requestList.push({
            ...baseRecord,
            statusNote: "Added you",
          });
        } else if (!pendingSentMap[uid]) {
          suggestionList.push(baseRecord);
        }
      }

      acceptedList.sort((a, b) => {
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        return a.displayName.localeCompare(b.displayName);
      });

      setFriends(acceptedList);
      setIncomingRequests(requestList);
      setSuggestions(suggestionList.slice(0, 25));
    } catch (err: any) {
      toast({
        title: "Couldn't load friends",
        description: err?.message || "Please check your connection and try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [currentUserId, toast]);

  useEffect(() => {
    loadFriendsData();
  }, [loadFriendsData]);

  useEffect(() => {
    if (!currentUserId) return;

    const channel = supabase
      .channel(`friends-snap-${currentUserId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "friends" },
        () => loadFriendsData()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "friendships" },
        () => loadFriendsData()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "friend_requests" },
        () => loadFriendsData()
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles" },
        (payload) => {
          const updated: any = payload.new;
          const uid = updated?.user_id || updated?.id;
          if (!uid || uid === currentUserId) return;

          setFriends((prev) =>
            prev.map((f) =>
              f.userId === uid
                ? {
                    ...f,
                    displayName:
                      updated.full_name ||
                      updated.display_name ||
                      updated.name ||
                      f.displayName,
                    username: updated.username || f.username,
                    avatarUrl: updated.avatar_url ?? f.avatarUrl,
                    isOnline:
                      typeof updated.is_online === "boolean"
                        ? updated.is_online
                        : f.isOnline,
                    lastSeen: updated.last_seen ?? f.lastSeen,
                    statusNote: updated.bio ?? f.statusNote,
                  }
                : f
            )
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUserId, loadFriendsData]);

  const handleAcceptRequest = async (person: FriendRecord) => {
    if (!currentUserId) return;
    try {
      if (person.relationTable === "friend_requests") {
        if (person.relationId) {
          await (supabase as any)
            .from("friend_requests")
            .update({ status: "accepted" })
            .eq("id", person.relationId);
        }
        await (supabase as any).from(activeTable).insert({
          user_id: currentUserId,
          friend_id: person.userId,
          status: "accepted",
        });
      } else {
        const table = person.relationTable || activeTable;
        if (person.relationId) {
          const { error } = await (supabase as any)
            .from(table)
            .update({ status: "accepted" })
            .eq("id", person.relationId);
          if (error) throw error;
        } else {
          const { error } = await (supabase as any)
            .from(table)
            .update({ status: "accepted" })
            .eq("user_id", person.userId)
            .eq("friend_id", currentUserId);
          if (error) throw error;
        }
      }

      toast({ title: `Added ${person.displayName}` });
      await loadFriendsData();
    } catch (err: any) {
      toast({
        title: "Couldn't accept request",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleDeclineRequest = async (person: FriendRecord) => {
    if (!currentUserId) return;
    try {
      const table = person.relationTable || activeTable;
      if (person.relationId) {
        const { error } = await (supabase as any)
          .from(table)
          .delete()
          .eq("id", person.relationId);
        if (error) throw error;
      } else if (table === "friend_requests") {
        await (supabase as any)
          .from("friend_requests")
          .delete()
          .eq("sender_id", person.userId)
          .eq("receiver_id", currentUserId);
      } else {
        await (supabase as any)
          .from(table)
          .delete()
          .eq("user_id", person.userId)
          .eq("friend_id", currentUserId);
      }

      setIncomingRequests((prev) => prev.filter((r) => r.userId !== person.userId));
    } catch (err: any) {
      toast({
        title: "Couldn't dismiss request",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleSendFriendRequest = async (person: FriendRecord) => {
    if (!currentUserId) return;
    const existingReqId = sentRequestIds[person.userId];

    try {
      if (existingReqId) {
        await (supabase as any).from(activeTable).delete().eq("id", existingReqId);
        await (supabase as any)
          .from("friend_requests")
          .delete()
          .eq("sender_id", currentUserId)
          .eq("receiver_id", person.userId);

        setSentRequestIds((prev) => {
          const next = { ...prev };
          delete next[person.userId];
          return next;
        });
      } else {
        const { data, error } = await (supabase as any)
          .from(activeTable)
          .insert({
            user_id: currentUserId,
            friend_id: person.userId,
            status: "pending",
          })
          .select("id")
          .single();

        if (error) {
          const { data: reqData, error: reqErr } = await (supabase as any)
            .from("friend_requests")
            .insert({
              sender_id: currentUserId,
              receiver_id: person.userId,
              status: "pending",
            })
            .select("id")
            .single();
          if (reqErr) throw reqErr;
          setSentRequestIds((prev) => ({
            ...prev,
            [person.userId]: reqData?.id || "sent",
          }));
        } else {
          setSentRequestIds((prev) => ({
            ...prev,
            [person.userId]: data?.id || "sent",
          }));
        }

        toast({ title: `Added ${person.displayName}` });
      }
    } catch (err: any) {
      toast({
        title: "Couldn't update request",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleRemoveFriend = async (person: FriendRecord) => {
    if (!currentUserId) return;
    try {
      const table = person.relationTable || activeTable;
      if (person.relationId) {
        await (supabase as any).from(table).delete().eq("id", person.relationId);
      } else {
        await (supabase as any)
          .from(table)
          .delete()
          .or(
            `and(user_id.eq.${currentUserId},friend_id.eq.${person.userId}),and(user_id.eq.${person.userId},friend_id.eq.${currentUserId})`
          );
      }

      setFriends((prev) => prev.filter((f) => f.userId !== person.userId));
      toast({ title: `Removed ${person.displayName}` });
    } catch (err: any) {
      toast({
        title: "Couldn't remove friend",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    }
  };

  const filteredFriends = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) =>
        f.displayName.toLowerCase().includes(q) ||
        f.username.toLowerCase().includes(q)
    );
  }, [friends, searchQuery]);

  const filteredSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return suggestions;
    return suggestions.filter(
      (s) =>
        s.displayName.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q)
    );
  }, [suggestions, searchQuery]);

  const openChat = (person: FriendRecord) => {
    navigate(`/chat/${person.userId}`, {
      state: {
        recipientId: person.userId,
        recipientName: person.displayName,
        recipientUsername: person.username,
        recipientAvatar: person.avatarUrl,
      },
    });
  };

  const openProfile = (person: FriendRecord) => {
    navigate(`/profile/${person.userId}`);
  };

  return (
    <Layout>
      <div className="w-full min-h-dvh bg-background text-foreground flex flex-col">
        {/* Snapchat-style Top Bar: Title + Add Friends pill + Search bar */}
        <header
          style={{
            paddingTop: "max(0.6rem, env(safe-area-inset-top))",
          }}
          className="
            sticky top-0 z-20 w-full
            bg-background/90 backdrop-blur-xl
            border-b border-border/60
          "
        >
          <div className="w-full px-4 sm:px-6 lg:px-8 pb-3">
            <div className="flex items-center justify-between gap-3 h-11">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-[22px] sm:text-[25px] font-black tracking-[-0.03em] text-foreground truncate">
                  Friends
                </h1>
                {friends.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-muted text-muted-foreground">
                    {friends.length}
                  </span>
                )}
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={SNAP_SPRING}
                onClick={() => navigate("/search")}
                aria-label="Add Friends"
                className="
                  h-9 px-3.5 rounded-full
                  bg-muted hover:bg-primary text-foreground hover:text-primary-foreground
                  inline-flex items-center gap-1.5
                  text-xs sm:text-sm font-extrabold
                  transition-colors select-none
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-ring
                "
              >
                <UserPlus className="h-4 w-4 stroke-[2.4]" />
                <span>Add Friends</span>
              </motion.button>
            </div>

            {/* Rounded Search Input */}
            <div className="mt-2 flex items-center gap-2">
              <div
                className={`
                  relative flex-1 flex items-center rounded-full
                  bg-muted text-foreground
                  transition-shadow
                  ${isSearchFocused ? "ring-2 ring-ring" : ""}
                `}
              >
                <Search className="ml-3.5 h-4 w-4 text-muted-foreground shrink-0" />
                <input
                  type="search"
                  value={searchQuery}
                  onFocus={() => setIsSearchFocused(true)}
                  onBlur={() => setIsSearchFocused(false)}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Friends"
                  aria-label="Search Friends"
                  className="
                    w-full bg-transparent px-3 py-2
                    text-[15px] font-semibold
                    text-foreground placeholder:text-muted-foreground
                    focus:outline-none
                  "
                />
                {searchQuery && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.88 }}
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="
                      mr-2.5 h-6 w-6 rounded-full
                      bg-background text-foreground
                      flex items-center justify-center
                    "
                  >
                    <X className="h-3.5 w-3.5 stroke-[2.5]" />
                  </motion.button>
                )}
              </div>

              <AnimatePresence>
                {isSearchFocused && (
                  <motion.button
                    type="button"
                    initial={{ opacity: 0, x: 6 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 6 }}
                    transition={{ duration: 0.14 }}
                    onClick={() => {
                      setSearchQuery("");
                      setIsSearchFocused(false);
                    }}
                    className="px-2 py-1.5 text-sm font-extrabold text-foreground shrink-0 select-none"
                  >
                    Cancel
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Full-bleed Smooth Scroll Container (fills mobile, tablet, and desktop) */}
        <main
          style={{
            WebkitOverflowScrolling: "touch",
            overscrollBehaviorY: "contain",
            paddingBottom: "max(5.5rem, calc(env(safe-area-inset-bottom) + 4rem))",
          }}
          className="flex-1 w-full px-4 sm:px-6 lg:px-8 pt-3 overflow-y-auto"
        >
          {/* ADDED ME (Incoming Friend Requests) */}
          <AnimatePresence>
            {incomingRequests.length > 0 && !searchQuery && (
              <motion.section
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                transition={SNAP_SPRING}
                aria-label="Added Me"
                className="mb-6"
              >
                <div className="flex items-center justify-between mb-2 px-0.5">
                  <h2 className="text-[12px] font-black uppercase tracking-wider text-muted-foreground">
                    Added Me
                  </h2>
                  <span className="text-[11px] font-extrabold text-primary">
                    {incomingRequests.length} new
                  </span>
                </div>

                <div className="divide-y divide-border/60 rounded-2xl bg-card border border-border overflow-hidden">
                  {incomingRequests.map((req) => (
                    <div
                      key={req.userId}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div
                        onClick={() => openProfile(req)}
                        className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer select-none"
                      >
                        <SnapAvatar
                          name={req.displayName}
                          username={req.username}
                          avatarUrl={req.avatarUrl}
                          isOnline={req.isOnline}
                        />
                        <div className="min-w-0">
                          <p className="font-extrabold text-[15px] leading-tight truncate text-card-foreground">
                            {req.displayName}
                          </p>
                          <p className="text-xs font-medium text-muted-foreground truncate mt-0.5">
                            @{req.username} • Added you
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          transition={SNAP_SPRING}
                          onClick={() => handleAcceptRequest(req)}
                          className="
                            h-8 px-3.5 rounded-full
                            bg-primary text-primary-foreground
                            text-xs font-extrabold
                            inline-flex items-center gap-1 select-none
                          "
                        >
                          <Check className="h-3.5 w-3.5 stroke-[2.8]" />
                          Accept
                        </motion.button>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.9 }}
                          transition={SNAP_SPRING}
                          onClick={() => handleDeclineRequest(req)}
                          aria-label={`Ignore ${req.displayName}`}
                          className="
                            h-8 w-8 rounded-full
                            bg-muted text-muted-foreground
                            inline-flex items-center justify-center select-none
                          "
                        >
                          <X className="h-4 w-4" />
                        </motion.button>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          {/* MY FRIENDS — Snapchat-style rows with streak pill + chat & snap buttons */}
          <section aria-label="My Friends" className="mb-7">
            <div className="flex items-center justify-between mb-2 px-0.5">
              <h2 className="text-[12px] font-black uppercase tracking-wider text-muted-foreground">
                My Friends
              </h2>
              <span className="text-[11px] font-bold text-muted-foreground">
                {filteredFriends.length}
              </span>
            </div>

            {loading ? (
              <div className="divide-y divide-border/60 rounded-2xl bg-card border border-border overflow-hidden">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <div key={idx} className="flex items-center gap-3.5 px-3.5 py-3 animate-pulse">
                    <div className="h-12 w-12 rounded-full bg-muted shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-32 rounded bg-muted" />
                      <div className="h-3 w-24 rounded bg-muted" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredFriends.length === 0 ? (
              <div className="py-12 px-4 text-center rounded-2xl bg-card border border-border">
                <Users className="mx-auto h-8 w-8 text-muted-foreground mb-2" />
                <p className="font-extrabold text-base text-card-foreground">
                  {searchQuery ? "No friends match search" : "No friends yet"}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {searchQuery
                    ? "Try a different name or username."
                    : "Tap Add on Quick Add below to build your list."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border/50">
                {filteredFriends.map((friend, index) => (
                  <motion.div
                    key={friend.userId}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...SNAP_SPRING, delay: Math.min(index * 0.02, 0.2) }}
                    className="
                      flex items-center justify-between gap-2.5
                      py-2.5 px-2 -mx-2 rounded-2xl
                      hover:bg-muted/60 active:bg-muted
                      transition-colors
                    "
                  >
                    {/* Main Row Tap -> Open Chat */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => openChat(friend)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openChat(friend);
                        }
                      }}
                      className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer select-none"
                    >
                      <SnapAvatar
                        name={friend.displayName}
                        username={friend.username}
                        avatarUrl={friend.avatarUrl}
                        isOnline={friend.isOnline}
                        onClick={(e) => {
                          e.stopPropagation();
                          openProfile(friend);
                        }}
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-extrabold text-[15.5px] leading-tight tracking-[-0.015em] truncate text-foreground">
                            {friend.displayName}
                          </span>

                          {typeof friend.streakCount === "number" && friend.streakCount > 0 && (
                            <span
                              title={`${friend.streakCount} day streak`}
                              className="
                                inline-flex items-center gap-0.5 px-1.5 py-0.5
                                rounded-full text-[11px] font-black
                                bg-primary/15 text-primary shrink-0
                              "
                            >
                              {friend.streakCount}
                              <Flame className="h-3 w-3 fill-primary text-primary" />
                            </span>
                          )}
                        </div>

                        <SnapStatusLine friend={friend} />
                      </div>
                    </div>

                    {/* Snapchat-style Right Quick Actions: Chat + Snap/Camera + More */}
                    <div className="flex items-center gap-1 shrink-0">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        transition={SNAP_SPRING}
                        onClick={() => openChat(friend)}
                        aria-label={`Chat with ${friend.displayName}`}
                        className="
                          h-9 w-9 rounded-full
                          bg-muted/80 hover:bg-primary hover:text-primary-foreground
                          text-foreground
                          inline-flex items-center justify-center
                          transition-colors select-none
                        "
                      >
                        <MessageCircle className="h-4 w-4" />
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        transition={SNAP_SPRING}
                        onClick={() => openChat(friend)}
                        aria-label={`Send snap to ${friend.displayName}`}
                        className="
                          h-9 w-9 rounded-full
                          bg-muted/80 hover:bg-primary hover:text-primary-foreground
                          text-foreground
                          inline-flex items-center justify-center
                          transition-colors select-none
                        "
                      >
                        <Camera className="h-4 w-4" />
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        transition={SNAP_SPRING}
                        onClick={() => setSelectedFriend(friend)}
                        aria-label={`More options for ${friend.displayName}`}
                        className="
                          h-8 w-8 rounded-full
                          text-muted-foreground hover:bg-muted hover:text-foreground
                          inline-flex items-center justify-center
                          transition-colors select-none
                        "
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </motion.button>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </section>

          {/* QUICK ADD — Horizontal Quick-Card Row on mobile/tablet + Full-bleed list below */}
          {filteredSuggestions.length > 0 && (
            <section aria-label="Quick Add" className="pt-1">
              <div className="flex items-center justify-between mb-2.5 px-0.5">
                <h2 className="text-[12px] font-black uppercase tracking-wider text-muted-foreground">
                  Quick Add
                </h2>
                <button
                  type="button"
                  onClick={() => navigate("/search")}
                  className="text-xs font-extrabold text-primary hover:opacity-80 select-none"
                >
                  See All
                </button>
              </div>

              {/* Snapchat Horizontal Quick Add Cards */}
              {!searchQuery && (
                <div
                  style={{ WebkitOverflowScrolling: "touch" }}
                  className="
                    flex gap-3 overflow-x-auto pb-3.5 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8
                    no-scrollbar
                  "
                >
                  {filteredSuggestions.slice(0, 10).map((person) => {
                    const isSent = Boolean(sentRequestIds[person.userId]);

                    return (
                      <div
                        key={person.userId}
                        onClick={() => openProfile(person)}
                        className="
                          w-32 sm:w-36 shrink-0 rounded-2xl
                          bg-card border border-border
                          p-3 flex flex-col items-center text-center
                          cursor-pointer select-none
                          hover:bg-muted/40 transition-colors
                        "
                      >
                        <SnapAvatar
                          name={person.displayName}
                          username={person.username}
                          avatarUrl={person.avatarUrl}
                          isOnline={person.isOnline}
                          size="lg"
                        />
                        <p className="mt-2 font-extrabold text-xs leading-tight truncate w-full text-card-foreground">
                          {person.displayName}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate w-full mt-0.5">
                          @{person.username}
                        </p>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          transition={SNAP_SPRING}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSendFriendRequest(person);
                          }}
                          className={`
                            mt-2.5 h-7 px-3 rounded-full text-[11px] font-extrabold
                            inline-flex items-center gap-1 select-none transition-colors
                            ${
                              isSent
                                ? "bg-muted text-muted-foreground border border-border"
                                : "bg-primary text-primary-foreground"
                            }
                          `}
                        >
                          {isSent ? (
                            <>
                              <UserCheck className="h-3 w-3" />
                              Added
                            </>
                          ) : (
                            <>
                              <UserPlus className="h-3 w-3" />
                              + Add
                            </>
                          )}
                        </motion.button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Full-width Quick Add List */}
              <div className="divide-y divide-border/50 mt-1">
                {filteredSuggestions.map((person) => {
                  const isSent = Boolean(sentRequestIds[person.userId]);

                  return (
                    <div
                      key={person.userId}
                      className="flex items-center justify-between gap-3 py-2.5 px-2 -mx-2 rounded-2xl"
                    >
                      <div
                        onClick={() => openProfile(person)}
                        className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer select-none"
                      >
                        <SnapAvatar
                          name={person.displayName}
                          username={person.username}
                          avatarUrl={person.avatarUrl}
                          isOnline={person.isOnline}
                        />
                        <div className="min-w-0">
                          <p className="font-extrabold text-[15px] leading-tight truncate text-foreground">
                            {person.displayName}
                          </p>
                          <p className="text-xs font-medium text-muted-foreground truncate mt-0.5">
                            @{person.username}
                            {person.statusNote ? ` • ${person.statusNote}` : ""}
                          </p>
                        </div>
                      </div>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        transition={SNAP_SPRING}
                        onClick={() => handleSendFriendRequest(person)}
                        className={`
                          h-8 px-3.5 rounded-full text-xs font-extrabold
                          inline-flex items-center gap-1 shrink-0 select-none
                          transition-colors
                          ${
                            isSent
                              ? "bg-muted text-muted-foreground border border-border"
                              : "bg-primary text-primary-foreground"
                          }
                        `}
                      >
                        {isSent ? (
                          <>
                            <UserCheck className="h-3.5 w-3.5" />
                            Added
                          </>
                        ) : (
                          <>
                            <UserPlus className="h-3.5 w-3.5" />
                            + Add
                          </>
                        )}
                      </motion.button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </main>

        {/* Native Bottom Sheet */}
        <AnimatePresence>
          {selectedFriend && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSelectedFriend(null)}
                className="fixed inset-0 z-40 bg-foreground/40 backdrop-blur-[2px]"
              />
              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={SNAP_SPRING}
                style={{
                  paddingBottom: "max(1.25rem, calc(env(safe-area-inset-bottom) + 4rem))",
                }}
                className="
                  fixed inset-x-0 bottom-0 z-50 w-full
                  rounded-t-3xl bg-popover text-popover-foreground
                  border-t border-border px-5 pt-3 shadow-2xl
                "
              >
                <div className="mx-auto mb-3.5 h-1.5 w-11 rounded-full bg-muted" />
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <p className="font-extrabold text-base">{selectedFriend.displayName}</p>
                    <p className="text-xs text-muted-foreground">@{selectedFriend.username}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedFriend(null)}
                    aria-label="Close options"
                    className="h-8 w-8 rounded-full bg-muted flex items-center justify-center"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedFriend;
                      setSelectedFriend(null);
                      openChat(target);
                    }}
                    className="w-full py-3 px-3.5 rounded-xl text-left text-sm font-bold hover:bg-muted flex items-center justify-between"
                  >
                    <span>Chat</span>
                    <MessageCircle className="h-4 w-4 text-muted-foreground" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedFriend;
                      setSelectedFriend(null);
                      openProfile(target);
                    }}
                    className="w-full py-3 px-3.5 rounded-xl text-left text-sm font-bold hover:bg-muted flex items-center justify-between"
                  >
                    <span>View Profile</span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedFriend;
                      setSelectedFriend(null);
                      handleRemoveFriend(target);
                    }}
                    className="w-full py-3 px-3.5 rounded-xl text-left text-sm font-bold text-destructive hover:bg-destructive/10 flex items-center justify-between"
                  >
                    <span>Remove Friend</span>
                    <UserMinus className="h-4 w-4" />
                  </button>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </Layout>
  );
}
