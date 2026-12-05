import React, { useMemo, useState } from "react";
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
  Sparkles,
  Users,
  ChevronRight,
} from "lucide-react";

type FriendStatusType = "new-chat" | "received" | "sent" | "opened" | "streak" | "none";

export interface SnapchatFriendItem {
  id: string;
  displayName: string;
  username: string;
  avatarUrl?: string;
  streakCount?: number;
  statusText: string;
  statusType: FriendStatusType;
  timeAgo?: string;
  isOnline?: boolean;
  isVerified?: boolean;
  zodiacOrBadge?: string;
  mutualFriends?: number;
}

interface FriendsPageProps {
  friends?: SnapchatFriendItem[];
  friendRequests?: SnapchatFriendItem[];
  quickAddSuggestions?: SnapchatFriendItem[];
  currentUserAvatar?: string;
  onOpenChat?: (friend: SnapchatFriendItem) => void;
  onOpenCamera?: (friend: SnapchatFriendItem) => void;
  onAcceptRequest?: (friendId: string) => void;
  onIgnoreRequest?: (friendId: string) => void;
  onAddFriend?: (friendId: string) => void;
  onOpenProfile?: (friend: SnapchatFriendItem) => void;
  onOpenAddFriendsModal?: () => void;
}

const DEFAULT_FRIENDS: SnapchatFriendItem[] = [
  {
    id: "f-1",
    displayName: "Kwame Mensah",
    username: "kwame.accra",
    streakCount: 42,
    statusText: "New Snap • Tap to view",
    statusType: "new-chat",
    timeAgo: "2m",
    isOnline: true,
    isVerified: true,
  },
  {
    id: "f-2",
    displayName: "Ama Boateng",
    username: "amaboateng",
    streakCount: 19,
    statusText: "Received • 14m ago",
    statusType: "received",
    timeAgo: "14m",
    isOnline: true,
  },
  {
    id: "f-3",
    displayName: "Kojo Asante",
    username: "kojo_vibes",
    streakCount: 88,
    statusText: "Delivered • 1h ago",
    statusType: "sent",
    timeAgo: "1h",
    isOnline: false,
  },
  {
    id: "f-4",
    displayName: "Efua Darko",
    username: "efuadarko",
    streakCount: 7,
    statusText: "Opened • 3h ago",
    statusType: "opened",
    timeAgo: "3h",
    isOnline: true,
  },
  {
    id: "f-5",
    displayName: "Yaw Osei",
    username: "yaw.osei",
    statusText: "Tap to start chatting",
    statusType: "none",
    timeAgo: "Yesterday",
    isOnline: false,
  },
];

const DEFAULT_REQUESTS: SnapchatFriendItem[] = [
  {
    id: "r-1",
    displayName: "Akosua Tetteh",
    username: "akosua.t",
    statusText: "Added you by username",
    statusType: "none",
    mutualFriends: 6,
  },
];

const DEFAULT_QUICK_ADD: SnapchatFriendItem[] = [
  {
    id: "q-1",
    displayName: "Nana Yaw Appiah",
    username: "nanayaw_a",
    statusText: "Quick Add",
    statusType: "none",
    mutualFriends: 12,
  },
  {
    id: "q-2",
    displayName: "Esi Quarshie",
    username: "esi.quarshie",
    statusText: "In your contacts",
    statusType: "none",
    mutualFriends: 4,
  },
  {
    id: "q-3",
    displayName: "Kofi Frimpong",
    username: "koffi.f",
    statusText: "Quick Add",
    statusType: "none",
    mutualFriends: 9,
  },
];

const NATIVE_SPRING = {
  type: "spring" as const,
  stiffness: 460,
  damping: 34,
  mass: 0.85,
};

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function StatusIndicator({ type }: { type: FriendStatusType }) {
  switch (type) {
    case "new-chat":
      return (
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#FF2D55] dark:text-[#FF4569]">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-[#FF2D55] dark:bg-[#FF4569] shadow-sm" />
          <span>New Chat</span>
        </span>
      );
    case "received":
      return (
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#0095F6] dark:text-[#38BDF8]">
          <span className="h-2.5 w-2.5 rounded-[3px] border-2 border-[#0095F6] dark:border-[#38BDF8]" />
          <span>New Snap</span>
        </span>
      );
    case "sent":
      return (
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-neutral-500 dark:text-neutral-400">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-neutral-400/80 dark:bg-neutral-500" />
          <span>Delivered</span>
        </span>
      );
    case "opened":
      return (
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-neutral-400 dark:text-neutral-500">
          <span className="h-2.5 w-2.5 rounded-[3px] border border-neutral-400 dark:border-neutral-600" />
          <span>Opened</span>
        </span>
      );
    case "streak":
      return (
        <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-amber-600 dark:text-amber-400">
          <Flame className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
          <span>Active Streak</span>
        </span>
      );
    default:
      return null;
  }
}

function FriendAvatar({
  friend,
  size = "md",
  onClick,
}: {
  friend: SnapchatFriendItem;
  size?: "sm" | "md" | "lg";
  onClick?: () => void;
}) {
  const dimensions =
    size === "sm"
      ? "h-11 w-11 text-sm"
      : size === "lg"
      ? "h-14 w-14 text-base"
      : "h-12 w-12 text-[15px]";

  const hasUnreadRing = friend.statusType === "new-chat" || friend.statusType === "received";

  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.92 }}
      transition={NATIVE_SPRING}
      aria-label={`Open ${friend.displayName}'s profile`}
      className={`relative shrink-0 rounded-full select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFC00] ${dimensions} ${
        hasUnreadRing
          ? "p-[2px] bg-gradient-to-tr from-[#FF2D55] via-[#FFFC00] to-[#00E5FF]"
          : "bg-neutral-200/80 dark:bg-neutral-800"
      }`}
    >
      <div className="relative h-full w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-900 flex items-center justify-center">
        {friend.avatarUrl ? (
          <img
            src={friend.avatarUrl}
            alt={friend.displayName}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="font-bold tracking-tight text-neutral-800 dark:text-neutral-100">
            {getInitials(friend.displayName)}
          </span>
        )}
      </div>

      {friend.isOnline && (
        <span
          title="Online"
          className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0B0C0E]"
        />
      )}
    </motion.button>
  );
}

export default function Friends({
  friends = DEFAULT_FRIENDS,
  friendRequests = DEFAULT_REQUESTS,
  quickAddSuggestions = DEFAULT_QUICK_ADD,
  currentUserAvatar,
  onOpenChat,
  onOpenCamera,
  onAcceptRequest,
  onIgnoreRequest,
  onAddFriend,
  onOpenProfile,
  onOpenAddFriendsModal,
}: FriendsPageProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const [handledRequestIds, setHandledRequestIds] = useState<Record<string, boolean>>({});
  const [activeActionFriend, setActiveActionFriend] = useState<SnapchatFriendItem | null>(null);

  const visibleRequests = useMemo(
    () => friendRequests.filter((req) => !handledRequestIds[req.id]),
    [friendRequests, handledRequestIds]
  );

  const filteredFriends = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) =>
        f.displayName.toLowerCase().includes(q) ||
        f.username.toLowerCase().includes(q)
    );
  }, [friends, searchQuery]);

  const filteredQuickAdd = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return quickAddSuggestions;
    return quickAddSuggestions.filter(
      (f) =>
        f.displayName.toLowerCase().includes(q) ||
        f.username.toLowerCase().includes(q)
    );
  }, [quickAddSuggestions, searchQuery]);

  const handleQuickAddClick = (item: SnapchatFriendItem) => {
    setAddedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }));
    onAddFriend?.(item.id);
  };

  const handleRequestAction = (id: string, accepted: boolean) => {
    setHandledRequestIds((prev) => ({ ...prev, [id]: true }));
    if (accepted) {
      onAcceptRequest?.(id);
    } else {
      onIgnoreRequest?.(id);
    }
  };

  return (
    <div
      className="
        w-full min-h-dvh
        bg-white text-neutral-950
        dark:bg-[#0B0C0E] dark:text-neutral-50
        selection:bg-[#FFFC00] selection:text-black
        flex flex-col
      "
    >
      {/* Top Native App Bar — Full-bleed across mobile, tablet, and desktop */}
      <header
        style={{
          paddingTop: "max(0.75rem, env(safe-area-inset-top))",
        }}
        className="
          sticky top-0 z-30 w-full
          bg-white/88 dark:bg-[#0B0C0E]/88
          backdrop-blur-xl
          border-b border-neutral-200/70 dark:border-neutral-800/80
        "
      >
        <div className="w-full px-4 sm:px-6 lg:px-8 pb-3">
          <div className="flex items-center justify-between gap-3 h-11">
            {/* Left: Profile Pill + Title */}
            <div className="flex items-center gap-3 min-w-0">
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={NATIVE_SPRING}
                onClick={() => onOpenProfile?.(friends[0])}
                aria-label="My Profile"
                className="
                  h-10 w-10 shrink-0 rounded-full
                  bg-[#FFFC00] text-black font-extrabold
                  flex items-center justify-center overflow-hidden
                  shadow-xs select-none
                "
              >
                {currentUserAvatar ? (
                  <img
                    src={currentUserAvatar}
                    alt="My profile"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="text-sm">ME</span>
                )}
              </motion.button>

              <h1 className="text-[22px] sm:text-[24px] font-extrabold tracking-[-0.03em] truncate">
                Friends
              </h1>
            </div>

            {/* Right: Native Action Buttons */}
            <div className="flex items-center gap-2 shrink-0">
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={NATIVE_SPRING}
                onClick={onOpenAddFriendsModal}
                aria-label="Add Friends"
                className="
                  h-10 px-3.5 rounded-full
                  bg-neutral-100 hover:bg-neutral-200/80
                  dark:bg-neutral-900 dark:hover:bg-neutral-800
                  text-neutral-900 dark:text-neutral-100
                  inline-flex items-center gap-1.5
                  text-sm font-bold select-none transition-colors
                "
              >
                <UserPlus className="h-4 w-4 stroke-[2.3]" />
                <span className="hidden sm:inline">Add Friends</span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={NATIVE_SPRING}
                onClick={() => setActiveActionFriend(friends[0] ?? null)}
                aria-label="More options"
                className="
                  h-10 w-10 rounded-full
                  bg-neutral-100 hover:bg-neutral-200/80
                  dark:bg-neutral-900 dark:hover:bg-neutral-800
                  text-neutral-900 dark:text-neutral-100
                  inline-flex items-center justify-center
                  select-none transition-colors
                "
              >
                <MoreHorizontal className="h-5 w-5" />
              </motion.button>
            </div>
          </div>

          {/* Native Pill Search Bar */}
          <div className="mt-2.5 flex items-center gap-2">
            <div
              className={`
                relative flex-1 flex items-center rounded-full
                bg-neutral-100 dark:bg-neutral-900/95
                transition-all duration-200
                ${
                  isSearchFocused
                    ? "ring-2 ring-neutral-900/15 dark:ring-white/20 bg-neutral-100 dark:bg-neutral-900"
                    : ""
                }
              `}
            >
              <Search className="ml-3.5 h-4 w-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setIsSearchFocused(true)}
                onBlur={() => setIsSearchFocused(false)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Friends"
                aria-label="Search Friends"
                className="
                  w-full bg-transparent px-3 py-2.5
                  text-[15px] font-medium
                  text-neutral-950 dark:text-neutral-50
                  placeholder:text-neutral-500 dark:placeholder:text-neutral-400
                  focus:outline-none
                "
              />
              {searchQuery && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.88 }}
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="mr-2.5 h-6 w-6 rounded-full bg-neutral-300/80 dark:bg-neutral-700 flex items-center justify-center text-neutral-800 dark:text-neutral-200"
                >
                  <X className="h-3.5 w-3.5 stroke-[2.5]" />
                </motion.button>
              )}
            </div>

            <AnimatePresence>
              {isSearchFocused && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, x: 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 8 }}
                  transition={{ duration: 0.16 }}
                  onClick={() => {
                    setSearchQuery("");
                    setIsSearchFocused(false);
                  }}
                  className="px-2 py-2 text-sm font-bold text-neutral-900 dark:text-neutral-100 shrink-0 select-none"
                >
                  Cancel
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Smooth Scrolling Main Container — Full width on tablet & desktop */}
      <main
        style={{
          WebkitOverflowScrolling: "touch",
          overscrollBehaviorY: "contain",
          paddingBottom: "max(6rem, calc(env(safe-area-inset-bottom) + 4.5rem))",
        }}
        className="flex-1 w-full px-4 sm:px-6 lg:px-8 pt-3 overflow-y-auto"
      >
        {/* Friend Requests Banner Section (Snapchat style) */}
        <AnimatePresence>
          {visibleRequests.length > 0 && !searchQuery && (
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, height: 0 }}
              transition={NATIVE_SPRING}
              aria-label="Friend Requests"
              className="mb-5"
            >
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-[13px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Added Me ({visibleRequests.length})
                </h2>
              </div>

              <div className="divide-y divide-neutral-100 dark:divide-neutral-800/70 rounded-2xl bg-neutral-50/90 dark:bg-neutral-900/65 border border-neutral-200/60 dark:border-neutral-800/80 overflow-hidden">
                {visibleRequests.map((req) => (
                  <motion.div
                    key={req.id}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, x: -40 }}
                    className="flex items-center justify-between gap-3 px-3.5 py-3"
                  >
                    <div
                      onClick={() => onOpenProfile?.(req)}
                      className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                    >
                      <FriendAvatar friend={req} size="md" />
                      <div className="min-w-0">
                        <p className="font-bold text-[15.5px] leading-snug truncate text-neutral-950 dark:text-neutral-50">
                          {req.displayName}
                        </p>
                        <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 truncate">
                          {req.username}
                          {req.mutualFriends ? ` • ${req.mutualFriends} mutuals` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        transition={NATIVE_SPRING}
                        onClick={() => handleRequestAction(req.id, true)}
                        className="
                          h-9 px-3.5 rounded-full
                          bg-[#FFFC00] text-black
                          text-xs font-extrabold tracking-tight
                          inline-flex items-center gap-1 select-none
                        "
                      >
                        <Check className="h-3.5 w-3.5 stroke-[2.8]" />
                        Accept
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.9 }}
                        transition={NATIVE_SPRING}
                        onClick={() => handleRequestAction(req.id, false)}
                        aria-label={`Ignore ${req.displayName}`}
                        className="
                          h-9 w-9 rounded-full
                          bg-neutral-200/80 dark:bg-neutral-800
                          text-neutral-700 dark:text-neutral-300
                          inline-flex items-center justify-center select-none
                        "
                      >
                        <X className="h-4 w-4" />
                      </motion.button>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* My Friends List — Full width across all viewports */}
        <section aria-label="My Friends" className="mb-7">
          <div className="flex items-center justify-between mb-2 px-0.5">
            <h2 className="text-[13px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              My Friends {filteredFriends.length > 0 ? `• ${filteredFriends.length}` : ""}
            </h2>
            {!searchQuery && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-400 dark:text-neutral-500">
                <Sparkles className="h-3.5 w-3.5 text-[#E6C200] dark:text-[#FFFC00]" />
                Tap to chat
              </span>
            )}
          </div>

          {filteredFriends.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="py-14 text-center rounded-2xl bg-neutral-50 dark:bg-neutral-900/50 border border-dashed border-neutral-200 dark:border-neutral-800"
            >
              <Users className="mx-auto h-8 w-8 text-neutral-400 mb-2" />
              <p className="font-bold text-base text-neutral-800 dark:text-neutral-200">
                No friends found
              </p>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
                Try searching a different name or username.
              </p>
            </motion.div>
          ) : (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800/75">
              {filteredFriends.map((friend, index) => (
                <motion.div
                  key={friend.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...NATIVE_SPRING, delay: Math.min(index * 0.025, 0.25) }}
                  className="
                    group flex items-center justify-between gap-3
                    py-2.5 px-1.5 -mx-1.5 rounded-2xl
                    hover:bg-neutral-100/70 dark:hover:bg-neutral-900/70
                    active:bg-neutral-100 dark:active:bg-neutral-900
                    transition-colors
                  "
                >
                  {/* Primary Row Tap -> Open Chat */}
                  <div
                    onClick={() => onOpenChat?.(friend)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onOpenChat?.(friend);
                      }
                    }}
                    className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer select-none"
                  >
                    <FriendAvatar
                      friend={friend}
                      size="md"
                      onClick={() => onOpenProfile?.(friend)}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[16px] leading-tight tracking-[-0.015em] truncate text-neutral-950 dark:text-neutral-50">
                          {friend.displayName}
                        </span>

                        {typeof friend.streakCount === "number" && friend.streakCount > 0 && (
                          <span
                            title={`${friend.streakCount} day streak`}
                            className="
                              inline-flex items-center gap-0.5 px-1.5 py-0.5
                              rounded-full text-[11.5px] font-extrabold
                              bg-amber-500/12 text-amber-700
                              dark:bg-amber-400/15 dark:text-amber-300
                              shrink-0
                            "
                          >
                            {friend.streakCount}
                            <Flame className="h-3 w-3 fill-amber-500 text-amber-500" />
                          </span>
                        )}
                      </div>

                      <div className="mt-0.5 flex items-center gap-2 min-w-0">
                        <StatusIndicator type={friend.statusType} />
                        <span className="text-[12.5px] font-medium text-neutral-500 dark:text-neutral-400 truncate">
                          {friend.statusText}
                        </span>
                        {friend.timeAgo && (
                          <span className="text-[11.5px] text-neutral-400 dark:text-neutral-500 shrink-0">
                            • {friend.timeAgo}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Native Quick-Action Buttons (Chat + Snap/Camera) */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.88 }}
                      transition={NATIVE_SPRING}
                      onClick={() => onOpenChat?.(friend)}
                      aria-label={`Chat with ${friend.displayName}`}
                      className="
                        h-9 w-9 rounded-full
                        bg-neutral-100 hover:bg-neutral-200/80
                        dark:bg-neutral-900 dark:hover:bg-neutral-800
                        text-neutral-700 dark:text-neutral-200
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
                      onClick={() => onOpenCamera?.(friend)}
                      aria-label={`Send snap to ${friend.displayName}`}
                      className="
                        h-9 w-9 rounded-full
                        bg-neutral-100 hover:bg-[#FFFC00] hover:text-black
                        dark:bg-neutral-900 dark:hover:bg-[#FFFC00] dark:hover:text-black
                        text-neutral-700 dark:text-neutral-200
                        inline-flex items-center justify-center
                        select-none transition-colors
                      "
                    >
                      <Camera className="h-4 w-4" />
                    </motion.button>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </section>

        {/* Quick Add Section — Snapchat signature horizontal + full-width list */}
        {filteredQuickAdd.length > 0 && (
          <section aria-label="Quick Add" className="pt-1">
            <div className="flex items-center justify-between mb-3 px-0.5">
              <h2 className="text-[13px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Quick Add
              </h2>
              <button
                type="button"
                onClick={onOpenAddFriendsModal}
                className="inline-flex items-center gap-0.5 text-xs font-bold text-neutral-700 dark:text-neutral-300 hover:opacity-80 select-none"
              >
                See All
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="divide-y divide-neutral-100 dark:divide-neutral-800/75">
              {filteredQuickAdd.map((person) => {
                const isAdded = !!addedIds[person.id];

                return (
                  <div
                    key={person.id}
                    className="flex items-center justify-between gap-3 py-2.5 px-1.5 -mx-1.5 rounded-2xl"
                  >
                    <div
                      onClick={() => onOpenProfile?.(person)}
                      className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer select-none"
                    >
                      <FriendAvatar friend={person} size="md" />
                      <div className="min-w-0">
                        <p className="font-bold text-[15.5px] leading-tight truncate text-neutral-950 dark:text-neutral-50">
                          {person.displayName}
                        </p>
                        <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                          {person.statusText}
                          {person.mutualFriends ? ` • ${person.mutualFriends} mutual friends` : ""}
                        </p>
                      </div>
                    </div>

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.92 }}
                      transition={NATIVE_SPRING}
                      onClick={() => handleQuickAddClick(person)}
                      className={`
                        h-9 px-4 rounded-full text-xs font-extrabold
                        inline-flex items-center gap-1.5 shrink-0 select-none
                        transition-colors
                        ${
                          isAdded
                            ? "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200"
                            : "bg-[#FFFC00] text-black hover:brightness-95"
                        }
                      `}
                    >
                      {isAdded ? (
                        <>
                          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                          Added
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-3.5 w-3.5 stroke-[2.4]" />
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

      {/* Native Bottom Sheet for Quick Options */}
      <AnimatePresence>
        {activeActionFriend && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setActiveActionFriend(null)}
              className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={NATIVE_SPRING}
              style={{
                paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))",
              }}
              className="
                fixed inset-x-0 bottom-0 z-50 w-full
                rounded-t-3xl
                bg-white dark:bg-[#141619]
                border-t border-neutral-200/80 dark:border-neutral-800
                px-5 pt-3 shadow-2xl
              "
            >
              <div className="mx-auto mb-4 h-1.5 w-11 rounded-full bg-neutral-300 dark:bg-neutral-700" />
              <div className="flex items-center justify-between mb-3">
                <div>
                  <p className="font-extrabold text-base text-neutral-950 dark:text-neutral-50">
                    {activeActionFriend.displayName}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    @{activeActionFriend.username}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveActionFriend(null)}
                  className="h-8 w-8 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onOpenChat?.(activeActionFriend);
                    setActiveActionFriend(null);
                  }}
                  className="w-full py-3 px-4 rounded-2xl text-left font-bold text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800/80 flex items-center justify-between"
                >
                  <span>Send a Chat</span>
                  <MessageCircle className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenCamera?.(activeActionFriend);
                    setActiveActionFriend(null);
                  }}
                  className="w-full py-3 px-4 rounded-2xl text-left font-bold text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800/80 flex items-center justify-between"
                >
                  <span>Send a Snap</span>
                  <Camera className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenProfile?.(activeActionFriend);
                    setActiveActionFriend(null);
                  }}
                  className="w-full py-3 px-4 rounded-2xl text-left font-bold text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800/80 flex items-center justify-between"
                >
                  <span>View Friendship Profile</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
