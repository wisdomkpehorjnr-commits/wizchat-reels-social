
import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import Layout from '@/components/Layout';
import CreatePost from '@/components/CreatePost';
import PostCard from '@/components/PostCard';
import StoriesSection from '@/components/StoriesSection';
import FriendsSuggestionCard from '@/components/FriendsSuggestionCard';
import PeopleYouMayKnowCard from '@/components/PeopleYouMayKnowCard';
import ReelsPromoCard from '@/components/ReelsPromoCard';
import { Button } from '@/components/ui/button';
import { RefreshCw, Search, Sparkles } from 'lucide-react';
import { dataService } from '@/services/dataService';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { FeedSkeleton } from '@/components/SkeletonLoaders';
import { SmartLoading } from '@/components/SmartLoading';
import GlobalSearch from '@/components/GlobalSearch';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { preloadPostsImages } from '@/services/preloadService';
import { offlineDataManager } from '@/services/offlineDataManager';
import type { CreatePostData } from '@/components/CreatePost';
import type { Post } from '@/types';
import { mergeFeedResponse } from '@/lib/feedMerge';

// =============================================
// PERSISTENT MODULE-LEVEL STORE (survives all remounts)
// =============================================
const HOME_FEED_CACHE_KEY = 'wizchat_home_feed_cache';
const HOME_FEED_SCROLL_KEY = 'wizchat_home_feed_scroll';
const HOME_FEED_MIN_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

interface HomeStore {
  posts: any[];
  scrollY: number;
  lastFetchTime: number;
  isInitialized: boolean;
  postCount: number;
}

const homeStore: HomeStore = {
  posts: [],
  scrollY: 0,
  lastFetchTime: 0,
  isInitialized: false,
  postCount: 0,
};

let tabVisible = !document.hidden;
document.addEventListener('visibilitychange', () => {
  tabVisible = !document.hidden;
});

(() => {
  if (homeStore.isInitialized) return;
  try {
    const cached = localStorage.getItem(HOME_FEED_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed?.data && Array.isArray(parsed.data) && parsed.data.length > 0) {
        homeStore.posts = parsed.data;
        homeStore.lastFetchTime = parsed.timestamp || 0;
        homeStore.postCount = parsed.data.length;
      }
    }
    const scrollCached = localStorage.getItem(HOME_FEED_SCROLL_KEY);
    if (scrollCached) {
      const scrollPos = JSON.parse(scrollCached);
      if (typeof scrollPos === 'number' && scrollPos > 0) homeStore.scrollY = scrollPos;
    }
  } catch {}
  homeStore.isInitialized = true;
})();

const saveToLocalStorage = (posts: any[], scrollY: number = homeStore.scrollY) => {
  try {
    localStorage.setItem(HOME_FEED_CACHE_KEY, JSON.stringify({ data: posts, timestamp: Date.now() }));
    localStorage.setItem(HOME_FEED_SCROLL_KEY, JSON.stringify(scrollY));
  } catch {}
};

const Home = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  useNetworkStatus();
  const hasCachedPosts = homeStore.posts.length > 0;
  const [posts, setPosts] = useState<any[]>(homeStore.posts);
  const [loading, setLoading] = useState(!hasCachedPosts);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [showSearch, setShowSearch] = useState<boolean>(() => {
    try { return sessionStorage.getItem('wizchat_search_open') === '1'; } catch { return false; }
  });

  useEffect(() => {
    try {
      if (showSearch) sessionStorage.setItem('wizchat_search_open', '1');
      else sessionStorage.removeItem('wizchat_search_open');
    } catch {}
  }, [showSearch]);

  useEffect(() => {
    const closeSearch = () => setShowSearch(false);
    window.addEventListener('wizchat-home-pressed', closeSearch);
    return () => window.removeEventListener('wizchat-home-pressed', closeSearch);
  }, []);

  const hasLoadedRef = useRef(false);
  const scrollRestoredRef = useRef(false);
  const isRestoringScrollRef = useRef(false);

  useLayoutEffect(() => {
    if (scrollRestoredRef.current || !hasCachedPosts) return;
    scrollRestoredRef.current = true;
    isRestoringScrollRef.current = true;
    const savedScrollY = homeStore.scrollY;
    if (savedScrollY > 0) {
      window.scrollTo(0, savedScrollY);
      requestAnimationFrame(() => {
        window.scrollTo(0, savedScrollY);
        requestAnimationFrame(() => {
          window.scrollTo(0, savedScrollY);
          isRestoringScrollRef.current = false;
        });
      });
    } else {
      isRestoringScrollRef.current = false;
    }
  }, [hasCachedPosts]);

  useEffect(() => {
    const handleScroll = () => {
      if (isRestoringScrollRef.current) return;
      homeStore.scrollY = window.scrollY;
      saveToLocalStorage(homeStore.posts, window.scrollY);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (posts.length > 0) preloadPostsImages(posts);
  }, [posts]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail || {};
      const { postId, isLiked, likeCount, userId } = detail;
      if (!postId) return;
      const apply = (list: any[]) => list.map((p) => {
        if (p.id !== postId) return p;
        const arr = Array.isArray(p.likes) ? [...p.likes] : [];
        let nextLikes = arr;
        if (userId) {
          const has = arr.some((l: any) => (typeof l === 'string' ? l === userId : l?.user_id === userId));
          if (isLiked && !has) nextLikes = [...arr, { user_id: userId }];
          if (!isLiked && has) nextLikes = arr.filter((l: any) => (typeof l === 'string' ? l !== userId : l?.user_id !== userId));
        }
        return { ...p, isLiked, likeCount, likes: nextLikes };
      });
      homeStore.posts = apply(homeStore.posts);
      saveToLocalStorage(homeStore.posts, homeStore.scrollY);
      setPosts((prev) => apply(prev));
    };
    window.addEventListener('post-like-changed', handler as EventListener);
    return () => window.removeEventListener('post-like-changed', handler as EventListener);
  }, []);

  useEffect(() => {
    if (posts.length > 0) {
      homeStore.posts = posts;
      homeStore.postCount = posts.length;
      saveToLocalStorage(posts, homeStore.scrollY);
    }
  }, [posts]);

  useEffect(() => {
    if (hasLoadedRef.current) return;
    hasLoadedRef.current = true;
    const now = Date.now();
    const isCacheStale = now - homeStore.lastFetchTime > HOME_FEED_MIN_REFRESH_INTERVAL_MS;
    if (hasCachedPosts && !isCacheStale) {
      setLoading(false);
      return;
    }
    if (!tabVisible && hasCachedPosts) {
      setLoading(false);
      return;
    }
    loadPosts(hasCachedPosts);
  }, [hasCachedPosts]);

  useEffect(() => {
    const handleRefreshHome = () => refreshFeed();
    window.addEventListener('refreshHome', handleRefreshHome);
    const jumpTo = (postId: string) => {
      setShowSearch(false);
      if (!homeStore.posts.some(post => post.id === postId)) {
        void dataService.getPostById(postId).then(post => {
          if (!post) return;
          setPosts(current => current.some(item => item.id === post.id) ? current : [post, ...current]);
        }).catch(() => undefined);
      }
      let tries = 0;
      const scrollToPost = () => {
        const postElement = document.querySelector(`[data-post-id="${postId}"]`);
        if (postElement) {
          postElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
          postElement.classList.add('ring-4', 'ring-primary', 'ring-offset-2', 'transition-all');
          setTimeout(() => postElement.classList.remove('ring-4', 'ring-primary', 'ring-offset-2'), 2000);
        } else if (tries++ < 20) {
          setTimeout(scrollToPost, 400);
        }
      };
      window.history.replaceState({}, '', '/');
      setTimeout(scrollToPost, 300);
    };
    const initialPost = new URLSearchParams(window.location.search).get('post');
    if (initialPost) jumpTo(initialPost);
    const onJump = (e: Event) => jumpTo((e as CustomEvent).detail);
    window.addEventListener('scroll-to-post', onJump);
    return () => {
      window.removeEventListener('refreshHome', handleRefreshHome);
      window.removeEventListener('scroll-to-post', onJump);
    };
  }, []);

  const loadPosts = useCallback(async (silent = false) => {
    if (!user || (!tabVisible && hasCachedPosts)) return;
    const requestedAt = Date.now();
    try {
      if (!silent) setLoading(true);
      setError(null);
      const [postsData, pinnedIds] = await Promise.all([
        dataService.getPosts(),
        dataService.getActivePinnedPosts(),
      ]);
      const pinnedPosts = postsData.filter(post => pinnedIds.includes(post.id));
      const otherPosts = postsData.filter(post => !pinnedIds.includes(post.id));
      const sortedPosts = mergeFeedResponse([...pinnedPosts, ...otherPosts], homeStore.posts, requestedAt);
      setPosts(sortedPosts);
      homeStore.posts = sortedPosts;
      homeStore.lastFetchTime = Date.now();
      homeStore.postCount = sortedPosts.length;
      saveToLocalStorage(sortedPosts, homeStore.scrollY);
      try { offlineDataManager.cacheFeed(sortedPosts, 2 * 60 * 60 * 1000).catch(() => {}); } catch {}
    } catch (error) {
      if (homeStore.posts.length === 0) setError(error instanceof Error ? error : new Error('Failed to fetch posts'));
    } finally {
      setLoading(false);
    }
  }, [user, hasCachedPosts]);

  const refreshFeed = async () => {
    const requestedAt = Date.now();
    setRefreshing(true);
    setError(null);
    try {
      const [postsData, pinnedIds] = await Promise.all([dataService.getPosts(), dataService.getActivePinnedPosts()]);
      const pinnedPosts = postsData.filter(post => pinnedIds.includes(post.id));
      const otherPosts = postsData.filter(post => !pinnedIds.includes(post.id));
      const freshPosts = mergeFeedResponse([...pinnedPosts, ...otherPosts], homeStore.posts, requestedAt);
      setPosts(freshPosts);
      homeStore.posts = freshPosts;
      homeStore.postCount = freshPosts.length;
      homeStore.lastFetchTime = Date.now();
      homeStore.scrollY = 0;
      saveToLocalStorage(freshPosts, 0);
      try { offlineDataManager.cacheFeed(freshPosts, 2 * 60 * 60 * 1000).catch(() => {}); } catch {}
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast({ title: 'Feed Refreshed', description: 'Your feed has been updated with the latest posts' });
    } catch (error) {
      setError(error instanceof Error ? error : new Error('Failed to refresh feed'));
      toast({ title: 'Error', description: 'Failed to refresh feed', variant: 'default' });
    } finally {
      setRefreshing(false);
    }
  };

  const handlePostCreated = async (postData: CreatePostData) => {
    if (!user) throw new Error('You must be signed in to create a post.');
    const optimisticPost: Post = {
      id: `temp-${crypto.randomUUID()}`,
      userId: user.id,
      user,
      content: postData.content,
      imageUrls: postData.imageUrls,
      imageUrl: postData.imageUrls?.[0],
      videoUrl: postData.videoUrl,
      mediaType: postData.mediaType,
      textStyle: postData.textStyle,
      isReel: postData.isReel,
      likes: [],
      comments: [],
      reactions: [],
      hashtags: [],
      createdAt: new Date(),
    };
    const addOptimisticPost = (nextPosts: Post[]) => {
      homeStore.posts = nextPosts;
      homeStore.postCount = nextPosts.length;
      saveToLocalStorage(nextPosts, 0);
      setPosts(nextPosts);
    };

    addOptimisticPost([optimisticPost, ...homeStore.posts]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      const createdPost = await dataService.createPost(postData);
      setPosts(currentPosts => {
        const updated = currentPosts.map(post => post.id === optimisticPost.id ? createdPost : post);
        homeStore.posts = updated;
        homeStore.postCount = updated.length;
        saveToLocalStorage(updated, 0);
        offlineDataManager.cacheFeed(updated, 2 * 60 * 60 * 1000).catch(error => {
          console.warn('Unable to cache the updated feed:', error);
        });
        return updated;
      });
      return { textStylePersisted: createdPost.textStylePersisted };
    } catch (error) {
      setPosts(currentPosts => {
        const updated = currentPosts.filter(post => post.id !== optimisticPost.id);
        homeStore.posts = updated;
        homeStore.postCount = updated.length;
        saveToLocalStorage(updated, homeStore.scrollY);
        return updated;
      });
      throw error;
    }
  };

  // All posts remain in the Home feed, including video posts and Reels.
  const regularPosts = useMemo(() => posts, [posts]);

  // Keep the Reels collection for the existing Reels promotional cards.
  const reelPosts = useMemo(
    () => posts.filter(post => post.isReel || post.videoUrl || post.mediaType === 'video'),
    [posts]
  );

  const reelRotationOffsetRef = useRef<number>(Math.random());
  const rotatedReelPosts = useMemo(() => {
    if (reelPosts.length <= 1) return reelPosts;
    const offset = Math.floor(reelRotationOffsetRef.current * reelPosts.length);
    return [...reelPosts.slice(offset), ...reelPosts.slice(0, offset)];
  }, [reelPosts]);

  return (
    <Layout>
      <div className="w-full px-3 py-6 sm:px-5 md:px-6 lg:px-8">
        <div className="mx-auto w-full md:max-w-none">
          <div className="mb-6 flex items-center justify-between">
            <h1 className="home-instagram-title text-3xl font-semibold text-foreground">Home</h1>

            {/* Modern rounded grey glass search and refresh buttons */}
            <div className="flex items-center gap-2">
              <Button
                onClick={() => setShowSearch(true)}
                aria-label="Global search"
                title="Search"
                variant="outline"
                size="icon"
                className="h-10 w-10 rounded-full border border-border/70 bg-card/65 text-muted-foreground shadow-sm backdrop-blur-xl transition-all duration-200 hover:border-primary/30 hover:bg-muted hover:text-foreground active:scale-95"
              >
                <Search className="h-[19px] w-[20px] stroke-[3.5]" />
              </Button>

              <Button
                onClick={refreshFeed}
                disabled={refreshing}
                aria-label="Refresh feed"
                title="Refresh feed"
                variant="outline"
                size="icon"
                className="h-10 w-10 rounded-full border border-border/70 bg-card/65 text-muted-foreground shadow-sm backdrop-blur-xl transition-all duration-200 hover:border-primary/30 hover:bg-muted hover:text-foreground active:scale-95 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-[20px] w-[19px] stroke-[3.5] ${
                    refreshing ? 'animate-spin' : ''
                  }`}
                />
              </Button>
            </div>
          </div>

          <div className="mb-6"><StoriesSection /></div>
          <div className="mb-6"><CreatePost onPostCreated={handlePostCreated} /></div>

          <SmartLoading
            isLoading={loading && posts.length === 0 && navigator.onLine}
            isError={error !== null && posts.length === 0}
            isEmpty={!loading && posts.length === 0}
            error={error}
            loadingFallback={<FeedSkeleton />}
            errorFallback={(retry) => (
              <div className="text-center py-12 space-y-4">
                <p className="text-destructive">Failed to load feed</p>
                <Button onClick={retry} variant="outline">Try Again</Button>
              </div>
            )}
            emptyFallback={
              <div className="flex justify-center px-2 py-10 sm:py-14">
                <div className="w-full max-w-md rounded-3xl border border-border/70 bg-card/80 px-6 py-9 text-center shadow-sm backdrop-blur-xl sm:px-8">
                  <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/10">
                    {navigator.onLine ? (
                      <Sparkles className="h-8 w-8" strokeWidth={1.9} />
                    ) : (
                      <RefreshCw className="h-8 w-8" strokeWidth={1.9} />
                    )}
                  </div>
                  <h2 className="text-lg font-bold tracking-tight text-foreground">
                    {navigator.onLine ? 'Your feed is just getting started' : "You're offline"}
                  </h2>
                  <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-muted-foreground">
                    {navigator.onLine
                      ? 'Follow people and share your moments. Their latest posts will show up here.'
                      : 'Your posts will appear here as soon as your connection is back.'}
                  </p>
                </div>
              </div>
            }
            onRetry={() => loadPosts()}
          >
            <div className="home-feed-list space-y-6">
              {regularPosts.map((post, index) => {
                const position = index + 1;
                const shouldShowReels = position % 8 === 0;
                const shouldShowPymk = position % 30 === 15;
                const promoIndex = position / 8 - 1;

                const hasVideo = !!(
                  post.videoUrl ||
                  post.mediaType === 'video' ||
                  post.isReel
                );

                return (
                  <div key={post.id} data-post-id={post.id} className="space-y-6">
                    <PostCard
                      post={post}
                      onPostUpdate={loadPosts}
                      autoPlayVideo={hasVideo}
                    />

                    {shouldShowPymk && <PeopleYouMayKnowCard />}
                    {shouldShowReels && (
                      <ReelsPromoCard
                        reels={rotatedReelPosts}
                        promoIndex={promoIndex}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </SmartLoading>
        </div>
      </div>
      <GlobalSearch isOpen={showSearch} onClose={() => setShowSearch(false)} />
    </Layout>
  );
};

export default Home;
