
import VerifiedBadge from '@/components/VerifiedBadge';
import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Search,
  UserPlus,
  Users,
  Loader2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { ProfileService } from '@/services/profileService';
import { useToast } from '@/hooks/use-toast';

interface FollowUser {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  bio: string | null;
  is_verified?: boolean;
}

const CACHE_KEY_PREFIX = 'wizchat_follow_data_';

const FollowersFollowing = () => {
  const { userId, tab } = useParams<{ userId: string; tab: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState(
    tab === 'following' ? 'following' : 'followers'
  );
  const [followers, setFollowers] = useState<FollowUser[]>([]);
  const [following, setFollowing] = useState<FollowUser[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [followingStates, setFollowingStates] = useState<Record<string, boolean>>({});
  const [profileName, setProfileName] = useState('');

  const targetUserId = userId || user?.id;

  useEffect(() => {
    setActiveTab(tab === 'following' ? 'following' : 'followers');
  }, [tab]);

  // Load cached information immediately.
  useEffect(() => {
    if (!targetUserId) return;

    try {
      const cached = localStorage.getItem(CACHE_KEY_PREFIX + targetUserId);

      if (cached) {
        const parsed = JSON.parse(cached);

        if (parsed.followers) setFollowers(parsed.followers);
        if (parsed.following) setFollowing(parsed.following);
        if (parsed.profileName) setProfileName(parsed.profileName);
        if (parsed.followingStates) {
          setFollowingStates(parsed.followingStates);
        }

        setLoading(false);
      }
    } catch (error) {
      console.warn('Could not load cached follow data:', error);
    }
  }, [targetUserId]);

  const saveToCache = useCallback((data: any) => {
    if (!targetUserId) return;

    try {
      localStorage.setItem(
        CACHE_KEY_PREFIX + targetUserId,
        JSON.stringify(data)
      );
    } catch (error) {
      console.warn('Could not save follow data:', error);
    }
  }, [targetUserId]);

  const loadData = useCallback(async () => {
    if (!targetUserId || !navigator.onLine) {
      setLoading(false);
      return;
    }

    setLoading((previous) =>
      followers.length === 0 && following.length === 0
        ? true
        : previous
    );

    try {
      const { data: profile } = await supabase
        .from('profiles')
        .select('name')
        .eq('id', targetUserId)
        .single();

      const name = profile?.name || '';
      setProfileName(name);

      // Load followers.
      const { data: followersRows, error: followersError } = await supabase
        .from('follows')
        .select('follower_id')
        .eq('following_id', targetUserId);

      if (followersError) throw followersError;

      let loadedFollowers: FollowUser[] = [];

      if (followersRows && followersRows.length > 0) {
        const followerIds = followersRows.map((item) => item.follower_id);

        const { data: followerProfiles, error } = await supabase
          .from('profiles')
          .select('id, name, username, avatar, bio, is_verified')
          .in('id', followerIds);

        if (error) throw error;

        loadedFollowers = (followerProfiles || []).map((person) => ({
          id: person.id,
          name: person.name || '',
          username: person.username || '',
          avatar: person.avatar,
          bio: person.bio,
          is_verified: person.is_verified,
        }));
      }

      setFollowers(loadedFollowers);

      // Load following.
      const { data: followingRows, error: followingError } = await supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', targetUserId);

      if (followingError) throw followingError;

      let loadedFollowing: FollowUser[] = [];

      if (followingRows && followingRows.length > 0) {
        const followingIds = followingRows.map((item) => item.following_id);

        const { data: followingProfiles, error } = await supabase
          .from('profiles')
          .select('id, name, username, avatar, bio, is_verified')
          .in('id', followingIds);

        if (error) throw error;

        loadedFollowing = (followingProfiles || []).map((person) => ({
          id: person.id,
          name: person.name || '',
          username: person.username || '',
          avatar: person.avatar,
          bio: person.bio,
          is_verified: person.is_verified,
        }));
      }

      setFollowing(loadedFollowing);

      // Load the current user's follow states.
      let states: Record<string, boolean> = {};

      if (user) {
        const { data: myFollows } = await supabase
          .from('follows')
          .select('following_id')
          .eq('follower_id', user.id);

        if (myFollows) {
          myFollows.forEach((item) => {
            states[item.following_id] = true;
          });
        }
      }

      setFollowingStates(states);

      saveToCache({
        followers: loadedFollowers,
        following: loadedFollowing,
        profileName: name,
        followingStates: states,
        timestamp: Date.now(),
      });
    } catch (error) {
      console.error('Error loading follow data:', error);
    } finally {
      setLoading(false);
    }
  }, [targetUserId, user, followers.length, following.length, saveToCache]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Keep the follow button responsive while the request completes.
  const handleFollowToggle = async (targetId: string) => {
    const isCurrentlyFollowing = !!followingStates[targetId];

    setFollowingStates((previous) => ({
      ...previous,
      [targetId]: !isCurrentlyFollowing,
    }));

    try {
      if (isCurrentlyFollowing) {
        await ProfileService.unfollowUser(targetId);
      } else {
        await ProfileService.followUser(targetId);
      }

      setFollowingStates((previous) => {
        const updated = { ...previous };

        saveToCache({
          followers,
          following,
          profileName,
          followingStates: updated,
          timestamp: Date.now(),
        });

        return updated;
      });
    } catch (error) {
      setFollowingStates((previous) => ({
        ...previous,
        [targetId]: isCurrentlyFollowing,
      }));

      toast({
        title: 'Could not update follow status',
        description: 'Please try again.',
        variant: 'destructive',
      });
    }
  };

  const filterUsers = (users: FollowUser[]) => {
    const term = searchTerm.trim().toLowerCase();

    if (!term) return users;

    return users.filter((person) =>
      person.name.toLowerCase().includes(term) ||
      person.username.toLowerCase().includes(term)
    );
  };

  const visibleUsers = filterUsers(
    activeTab === 'followers' ? followers : following
  );

  const renderUserRow = (person: FollowUser) => {
    const isMe = person.id === user?.id;
    const isFollowingThem = !!followingStates[person.id];

    return (
      <article
        key={person.id}
        className="flex min-h-[76px] items-center gap-3 px-3 py-3 transition-colors active:bg-muted/50 sm:px-4"
      >
        <button
          type="button"
          onClick={() => navigate(`/profile/${person.id}`)}
          aria-label={`View ${person.name}'s profile`}
          className="shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Avatar className="h-[50px] w-[50px] ring-1 ring-border/60">
            <AvatarImage src={person.avatar || undefined} alt={person.name} />
            <AvatarFallback className="bg-primary/10 font-bold text-primary">
              {person.name?.charAt(0)?.toUpperCase() || '?'}
            </AvatarFallback>
          </Avatar>
        </button>

        <button
          type="button"
          onClick={() => navigate(`/profile/${person.id}`)}
          className="min-w-0 flex-1 text-left"
        >
          <span className="flex items-center gap-1">
            <span className="truncate text-sm font-bold text-foreground">
              {person.name}
            </span>

            {person.is_verified && (
              <VerifiedBadge size={15} className="shrink-0" />
            )}
          </span>

          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            @{person.username}
          </span>

          {person.bio && (
            <span className="mt-1 block truncate text-xs text-muted-foreground/80">
              {person.bio}
            </span>
          )}
        </button>

        {!isMe && (
          <Button
            size="sm"
            variant={isFollowingThem ? 'secondary' : 'default'}
            onClick={() => handleFollowToggle(person.id)}
            className={`h-9 min-w-[94px] shrink-0 rounded-full px-4 text-xs font-bold transition-transform active:scale-95 ${
              isFollowingThem ? 'border border-border/60' : ''
            }`}
          >
            {isFollowingThem ? 'Following' : 'Follow'}
          </Button>
        )}
      </article>
    );
  };

  const EmptyState = ({ type }: { type: string }) => (
    <div className="flex min-h-[48vh] flex-col items-center justify-center px-6 text-center">
      <div className="mb-4 flex h-[76px] w-[76px] items-center justify-center rounded-full bg-primary/10">
        <UserPlus className="h-8 w-8 text-primary" />
      </div>

      <h2 className="text-base font-bold text-foreground">
        {searchTerm
          ? 'No matching people'
          : `No ${type} yet`}
      </h2>

      <p className="mt-2 max-w-[260px] text-sm leading-relaxed text-muted-foreground">
        {searchTerm
          ? 'Try searching with a different name or username.'
          : type === 'followers'
            ? 'When people follow this profile, they will appear here.'
            : 'People this account follows will appear here.'}
      </p>

      {searchTerm && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setSearchTerm('')}
          className="mt-3 rounded-full text-primary"
        >
          Clear search
        </Button>
      )}
    </div>
  );

  return (
    <main className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-background">

      {/* Compact native-style header */}
      <header className="z-20 shrink-0 border-b border-border/50 bg-background/95 backdrop-blur-xl">
        <div className="mx-auto flex min-h-[60px] w-full max-w-2xl items-center gap-3 px-3 sm:px-5">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Go back"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted active:scale-95"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold text-foreground">
              {profileName || 'Profile'}
            </h1>
            <p className="text-[11px] text-muted-foreground">
              {followers.length} followers · {following.length} following
            </p>
          </div>

          <Users className="mr-1 h-5 w-5 shrink-0 text-primary" />
        </div>

        {/* Integrated search */}
        <div className="mx-auto w-full max-w-2xl px-3 pb-3 sm:px-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

            <Input
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search people"
              aria-label="Search followers and following"
              className="h-10 rounded-full border-0 bg-muted/70 pl-10 pr-10 text-sm focus-visible:ring-1 focus-visible:ring-primary"
            />

            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-background"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Native-feeling segmented tabs */}
        <div className="mx-auto w-full max-w-2xl px-3 sm:px-5">
          <Tabs
            value={activeTab}
            onValueChange={setActiveTab}
            className="w-full"
          >
            <TabsList className="grid h-11 w-full grid-cols-2 rounded-xl bg-muted/70 p-1">
              <TabsTrigger
                value="followers"
                className="rounded-lg text-sm font-semibold data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                Followers
                <span className="ml-1.5 text-xs opacity-70">
                  {followers.length}
                </span>
              </TabsTrigger>

              <TabsTrigger
                value="following"
                className="rounded-lg text-sm font-semibold data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                Following
                <span className="ml-1.5 text-xs opacity-70">
                  {following.length}
                </span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <div className="h-3" />
      </header>

      {/* Scrollable people list */}
      <section className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-2xl pb-8">
          {loading ? (
            <div className="flex min-h-[45vh] flex-col items-center justify-center gap-3">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
              <p className="text-xs font-medium text-muted-foreground">
                Loading people
              </p>
            </div>
          ) : visibleUsers.length > 0 ? (
            <div className="divide-y divide-border/40">
              {visibleUsers.map(renderUserRow)}
            </div>
          ) : (
            <EmptyState type={activeTab} />
          )}
        </div>
      </section>
    </main>
  );
};

export default FollowersFollowing;
