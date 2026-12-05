import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Search,
  UserPlus,
  MoreHorizontal,
  MessageCircle,
  Check,
  X,
  Users,
  ChevronRight,
  UserCheck,
  Sparkles,
} from "lucide-react";
import Layout from "@/components/Layout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";

export interface FriendRecord {
  id: string;
  friendshipId?: string;
  userId: string;
  displayName: string;
  username: string;
  avatarUrl?: string | null;
  isOnline?: boolean;
  lastSeen?: string | null;
  streakCount?: number;
  mutualCount?: number;
  statusNote?: string | null;
  createdAt?: string;
}

const NATIVE_SPRING = {
  type: "spring" as const,
  stiffness: 450,
  damping: 34,
  mass: 0.85,
};

function getInitials(name: string): string {
  const parts = (name || "U").trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "U";
}

function AvatarCircle({
  name,
  username,
  avatarUrl,
  isOnline,
  onClick,
}: {
  name: string;
  username: string;
  avatarUrl?: string | null;
  isOnline?: boolean;
  onClick?: () => void;
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.92 }}
      transition={NATIVE_SPRING}
      onClick={onClick}
      aria-label={`View ${name}'s profile`}
      className="
        relative h-12 w-12 sm:h-13 sm:w-13 shrink-0 rounded-full
        bg-muted text-foreground
        border border-border/70
        flex items-center justify-center overflow-hidden
        select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-ring
      "
    >
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={name || username}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="text-sm font-bold tracking-tight text-foreground">
          {getInitials(name || username)}
        </span>
      )}

      {isOnline && (
        <span
          aria-label="Online"
          className="
            absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full
            bg-primary ring-2 ring-background
          "
        />
      )}
    </motion.button>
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
  const [sentRequestIds, setSentRequestIds] = useState<Record<string, boolean>>({});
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
      const { data: friendships, error: friendshipErr } = await supabase
        .from("friendships")
        .select("*")
        .or(`user_id.eq.${currentUserId},friend_id.eq.${currentUserId}`);

      if (friendshipErr) throw friendshipErr;

      const acceptedPartnerIds = new Set<string>();
      const requestSenderIds = new Set<string>();
      const pendingSentIds: Record<string, boolean> = {};
      const friendshipByPartner = new Map<string, { id: string; created_at?: string }>();

      for (const row of friendships ?? []) {
        const isRequester = row.user_id === currentUserId;
        const partnerId = isRequester ? row.friend_id : row.user_id;
        if (!partnerId || partnerId === currentUserId) continue;

        if (row.status === "accepted") {
          acceptedPartnerIds.add(partnerId);
          friendshipByPartner.set(partnerId, { id: row.id, created_at: row.created_at });
        } else if (row.status === "pending") {
          if (isRequester) {
            pendingSentIds[partnerId] = true;
          } else {
            requestSenderIds.add(partnerId);
            friendshipByPartner.set(partnerId, { id: row.id, created_at: row.created_at });
          }
        }
      }

      setSentRequestIds(pendingSentIds);

      const { data: profiles, error: profilesErr } = await supabase
        .from("profiles")
        .select("*")
        .neq("id", currentUserId)
        .limit(100);

      if (profilesErr) throw profilesErr;

      const profileList = profiles ?? [];
      const mapProfile = (p: any, mode: "friend" | "request" | "suggestion"): FriendRecord => {
        const displayName =
          p.full_name || p.display_name || p.name || p.username || "WizChat User";
        const username = p.username || p.handle || "user";
        const meta = friendshipByPartner.get(p.id);

        return {
          id: meta?.id || p.id,
          friendshipId: meta?.id,
          userId: p.id,
          displayName,
          username,
          avatarUrl: p.avatar_url || p.profile_picture || null,
          isOnline: Boolean(p.is_online),
          lastSeen: p.last_seen || null,
          streakCount: typeof p.streak_count === "number" ? p.streak_count : 0,
          statusNote:
            mode === "friend"
              ? p.bio || p.status_text || null
              : mode === "request"
              ? "Sent you a friend request"
              : p.bio || null,
          createdAt: meta?.created_at || p.created_at,
        };
      };

      const acceptedList: FriendRecord[] = [];
      const requestList: FriendRecord[] = [];
      const suggestionList: FriendRecord[] = [];

      for (const p of profileList) {
        if (acceptedPartnerIds.has(p.id)) {
          acceptedList.push(mapProfile(p, "friend"));
        } else if (requestSenderIds.has(p.id)) {
          requestList.push(mapProfile(p, "request"));
        } else if (!pendingSentIds[p.id]) {
          suggestionList.push(mapProfile(p, "suggestion"));
        }
      }

      acceptedList.sort((a, b) => {
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        return a.displayName.localeCompare(b.displayName);
      });

      setFriends(acceptedList);
      setIncomingRequests(requestList);
      setSuggestions(suggestionList.slice(0, 20));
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

  // Real-time listener for friendships & online/profile updates
  useEffect(() => {
    if (!currentUserId) return;

    const channel = supabase
      .channel(`friends-realtime-${currentUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "friendships",
        },
        (payload) => {
          const row: any = payload.new || payload.old;
          if (!row) return;
          if (row.user_id === currentUserId || row.friend_id === currentUserId) {
            loadFriendsData();
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
        },
        (payload) => {
          const updated: any = payload.new;
          if (!updated?.id || updated.id === currentUserId) return;

          setFriends((prev) =>
            prev.map((f) =>
              f.userId === updated.id
                ? {
                    ...f,
                    displayName:
                      updated.full_name || updated.display_name || updated.name || f.displayName,
                    username: updated.username || f.username,
                    avatarUrl: updated.avatar_url ?? f.avatarUrl,
                    isOnline:
                      typeof updated.is_online === "boolean" ? updated.is_online : f.isOnline,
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
      if (person.friendshipId) {
        const { error } = await supabase
          .from("friendships")
          .update({ status: "accepted" })
          .eq("id", person.friendshipId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("friendships")
          .update({ status: "accepted" })
          .eq("user_id", person.userId)
          .eq("friend_id", currentUserId);
        if (error) throw error;
      }

      toast({ title: `You and ${person.displayName} are now friends` });
      await loadFriendsData();
    } catch (err: any) {
      toast({
        title: "Failed to accept request",
        description: err?.message || "Try again.",
        variant: "destructive",
      });
    }
  };

  const handleDeclineRequest = async (person: FriendRecord) => {
    if (!currentUserId) return;
    try {
      if (person.friendshipId) {
        const { error } = await supabase
          .from("friendships")
          .delete()
          .eq("id", person.friendshipId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("friendships")
          .delete()
          .eq("user_id", person.userId)
          .eq("friend_id", currentUserId);
        if (error) throw error;
      }

      setIncomingRequests((prev) => prev.filter((r) => r.userId !== person.userId));
    } catch (err: any) {
      toast({
        title: "Failed to dismiss request",
        description: err?.message || "Try again.",
        variant: "destructive",
      });
    }
  };

  const handleSendFriendRequest = async (person: FriendRecord) => {
    if (!currentUserId) return;
    const alreadySent = Boolean(sentRequestIds[person.userId]);

    try {
      if (alreadySent) {
        const { error } = await supabase
          .from("friendships")
          .delete()
          .eq("user_id", currentUserId)
          .eq("friend_id", person.userId);
        if (error) throw error;

        setSentRequestIds((prev) => {
          const next = { ...prev };
          delete next[person.userId];
          return next;
        });
      } else {
        const { error } = await supabase.from("friendships").insert({
          user_id: currentUserId,
          friend_id: person.userId,
          status: "pending",
        });
        if (error) throw error;

        setSentRequestIds((prev) => ({ ...prev, [person.userId]: true }));
        toast({ title: `Friend request sent to ${person.displayName}` });
      }
    } catch (err: any) {
      toast({
        title: "Couldn't update request",
        description: err?.message || "Try again.",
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
      <div
        className="
          w-full min-h-dvh
          bg-background text-foreground
          flex flex-col
        "
      >
        {/* Native Sticky Header */}
        <header
          style={{
            paddingTop: "max(0.65rem, env(safe-area-inset-top))",
          }}
          className="
            sticky top-0 z-20 w-full
            bg-background/85 backdrop-blur-xl
            border-b border-border/70
          "
        >
          <div className="w-full px-4 sm:px-6 lg:px-8 pb-3">
            <div className="flex items-center justify-between gap-3 h-11">
              <div className="flex items-center gap-2.5 min-w-0">
                <h1 className="text-[22px] sm:text-[25px] font-extrabold tracking-[-0.03em] text-foreground truncate">
                  Friends
                </h1>
                {friends.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-muted text-muted-foreground">
                    {friends.length}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={NATIVE_SPRING}
                  onClick={() => navigate("/search")}
                  aria-label="Add Friends"
                  className="
                    h-10 px-3.5 rounded-full
                    bg-primary text-primary-foreground
                    inline-flex items-center gap-1.5
                    text-xs sm:text-sm font-bold
                    select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-ring
                  "
                >
                  <UserPlus className="h-4 w-4 stroke-[2.4]" />
                  <span>Add Friends</span>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={NATIVE_SPRING}
                  onClick={() => setSelectedFriend(friends[0] ?? null)}
                  aria-label="Friend options"
                  className="
                    h-10 w-10 rounded-full
                    bg-muted hover:bg-muted/80
                    text-foreground
                    inline-flex items-center justify-center
                    select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-ring
                  "
                >
                  <MoreHorizontal className="h-5 w-5" />
                </motion.button>
              </div>
            </div>

            {/* Search Pill */}
            <div className="mt-2.5 flex items-center gap-2">
              <div
                className={`
                  relative flex-1 flex items-center rounded-full
                  bg-muted/90 text-foreground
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
                  placeholder="Search friends"
                  aria-label="Search friends"
                  className="
                    w-full bg-transparent px-3 py-2.5
                    text-[15px] font-medium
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
                      bg-background/80 text-foreground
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
                    transition={{ duration: 0.15 }}
                    onClick={() => {
                      setSearchQuery("");
                      setIsSearchFocused(false);
                    }}
                    className="px-2 py-2 text-sm font-bold text-foreground shrink-0 select-none"
                  >
                    Cancel
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Smooth Scrolling Body — Full-bleed across mobile, tablet, and desktop */}
        <main
          style={{
            WebkitOverflowScrolling: "touch",
            overscrollBehaviorY: "contain",
            paddingBottom: "max(5.5rem, calc(env(safe-area-inset-bottom) + 4rem))",
          }}
          className="flex-1 w-full px-4 sm:px-6 lg:px-8 pt-3 overflow-y-auto"
        >
          {/* Incoming Friend Requests */}
          <AnimatePresence>
            {incomingRequests.length > 0 && !searchQuery && (
              <motion.section
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                transition={NATIVE_SPRING}
                aria-label="Friend requests"
                className="mb-6"
              >
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2 px-0.5">
                  Added Me ({incomingRequests.length})
                </h2>

                <div className="divide-y divide-border/60 rounded-2xl bg-card border border-border overflow-hidden">
                  {incomingRequests.map((req) => (
                    <div
                      key={req.userId}
                      className="flex items-center justify-between gap-3 px-3.5 py-3"
                    >
                      <div
                        onClick={() => openProfile(req)}
                        className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer select-none"
                      >
                        <AvatarCircle
                          name={req.displayName}
                          username={req.username}
                          avatarUrl={req.avatarUrl}
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-[15px] leading-snug truncate text-card-foreground">
                            {req.displayName}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            @{req.username}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          transition={NATIVE_SPRING}
                          onClick={() => handleAcceptRequest(req)}
                          className="
                            h-9 px-3.5 rounded-full
                            bg-primary text-primary-foreground
                            text-xs font-bold
                            inline-flex items-center gap-1 select-none
                          "
                        >
                          <Check className="h-3.5 w-3.5 stroke-[2.6]" />
                          Accept
                        </motion.button>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.9 }}
                          transition={NATIVE_SPRING}
                          onClick={() => handleDeclineRequest(req)}
                          aria-label={`Ignore request from ${req.displayName}`}
                          className="
                            h-9 w-9 rounded-full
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

          {/* My Friends List */}
          <section aria-label="My Friends" className="mb-7">
            <div className="flex items-center justify-between mb-2 px-0.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                My Friends
              </h2>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                Live
              </span>
            </div>

            {loading ? (
              <div className="divide-y divide-border/60 rounded-2xl bg-card border border-border overflow-hidden">
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="flex items-center gap-3.5 px-3.5 py-3 animate-pulse">
                    <div className="h-12 w-12 rounded-full bg-muted shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-36 rounded bg-muted" />
                      <div className="h-3 w-24 rounded bg-muted" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredFriends.length === 0 ? (
              <div className="py-12 px-4 text-center rounded-2xl bg-card border border-border">
                <Users className="mx-auto h-8 w-8 text-muted-foreground mb-2" />
                <p className="font-bold text-base text-card-foreground">
                  {searchQuery ? "No matching friends" : "No friends yet"}
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                  {searchQuery
                    ? "Try a different name or username."
                    : "Add people from suggestions below to start chatting."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {filteredFriends.map((friend, index) => (
                  <motion.div
                    key={friend.userId}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...NATIVE_SPRING, delay: Math.min(index * 0.02, 0.2) }}
                    className="
                      flex items-center justify-between gap-3
                      py-2.5 px-2 -mx-2 rounded-2xl
                      hover:bg-muted/60 active:bg-muted
                      transition-colors
                    "
                  >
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
                      className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer select-none"
                    >
                      <AvatarCircle
                        name={friend.displayName}
                        username={friend.username}
                        avatarUrl={friend.avatarUrl}
                        isOnline={friend.isOnline}
                        onClick={() => openProfile(friend)}
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[15.5px] leading-tight tracking-[-0.015em] truncate text-foreground">
                            {friend.displayName}
                          </span>
                          {typeof friend.streakCount === "number" && friend.streakCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-primary/15 text-primary shrink-0">
                              {friend.streakCount}d
                            </span>
                          )}
                        </div>

                        <p className="mt-0.5 text-xs font-medium text-muted-foreground truncate">
                          {friend.isOnline
                            ? "Online now"
                            : friend.statusNote || `@${friend.username}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        transition={NATIVE_SPRING}
                        onClick={() => openChat(friend)}
                        aria-label={`Message ${friend.displayName}`}
                        className="
                          h-9 w-9 rounded-full
                          bg-muted hover:bg-primary hover:text-primary-foreground
                          text-foreground
                          inline-flex items-center justify-center
                          select-none transition-colors
                        "
                      >
                        <MessageCircle className="h-4 w-4" />
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        transition={NATIVE_SPRING}
                        onClick={() => setSelectedFriend(friend)}
                        aria-label={`More options for ${friend.displayName}`}
                        className="
                          h-9 w-9 rounded-full
                          bg-muted hover:bg-muted/80
                          text-muted-foreground hover:text-foreground
                          inline-flex items-center justify-center
                          select-none transition-colors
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

          {/* Quick Add / People on WizChat */}
          {filteredSuggestions.length > 0 && (
            <section aria-label="Quick Add">
              <div className="flex items-center justify-between mb-2 px-0.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Quick Add
                </h2>
              </div>

              <div className="divide-y divide-border/60">
                {filteredSuggestions.map((person) => {
                  const isSent = Boolean(sentRequestIds[person.userId]);

                  return (
                    <div
                      key={person.userId}
                      className="flex items-center justify-between gap-3 py-2.5 px-2 -mx-2 rounded-2xl"
                    >
                      <div
                        onClick={() => openProfile(person)}
                        className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer select-none"
                      >
                        <AvatarCircle
                          name={person.displayName}
                          username={person.username}
                          avatarUrl={person.avatarUrl}
                          isOnline={person.isOnline}
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-[15px] leading-tight truncate text-foreground">
                            {person.displayName}
                          </p>
                          <p className="text-xs text-muted-foreground truncate mt-0.5">
                            @{person.username}
                            {person.statusNote ? ` • ${person.statusNote}` : ""}
                          </p>
                        </div>
                      </div>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        transition={NATIVE_SPRING}
                        onClick={() => handleSendFriendRequest(person)}
                        className={`
                          h-9 px-3.5 rounded-full text-xs font-bold
                          inline-flex items-center gap-1.5 shrink-0 select-none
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
                            Requested
                          </>
                        ) : (
                          <>
                            <UserPlus className="h-3.5 w-3.5" />
                            Add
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
                transition={NATIVE_SPRING}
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
                    <p className="font-bold text-base">{selectedFriend.displayName}</p>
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
                    className="w-full py-3 px-3.5 rounded-xl text-left text-sm font-semibold hover:bg-muted flex items-center justify-between"
                  >
                    <span>Send Message</span>
                    <MessageCircle className="h-4 w-4 text-muted-foreground" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedFriend;
                      setSelectedFriend(null);
                      openProfile(target);
                    }}
                    className="w-full py-3 px-3.5 rounded-xl text-left text-sm font-semibold hover:bg-muted flex items-center justify-between"
                  >
                    <span>View Profile</span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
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
