import VerifiedBadge from '@/components/VerifiedBadge';
import React, { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import {
  Plus,
  Eye,
  Camera,
  X,
  Trash2,
  ChevronLeft,
  ChevronRight,
  WifiOff,
  ImagePlus,
  Type,
  Send,
  RotateCcw
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Story } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { MediaService } from '@/services/mediaService';
import { useToast } from '@/components/ui/use-toast';
import { useImageCache } from '@/hooks/useImageCache';
import { preloadStoriesMedia } from '@/services/preloadService';
import FullScreenStoryViewer from '@/components/FullScreenStoryViewer';

interface GroupedStory {
  userId: string;
  user: Story['user'];
  stories: Story[];
  latestStory: Story;
}

const STORIES_CACHE_KEY = 'wizchat_stories_cache';
const STORIES_MIN_REFRESH_INTERVAL_MS = 2 * 60 * 1000;

const storiesStore = {
  stories: [] as Story[],
  lastFetchTime: 0,
  hasInitialized: false,
  hasCompletedInitialFetch: false,
  isFetching: false,
  refreshRequested: false,
};

const initializeStoriesFromLocalStorage = () => {
  if (storiesStore.hasInitialized) return;

  try {
    const cached = localStorage.getItem(STORIES_CACHE_KEY);

    if (cached) {
      const parsed = JSON.parse(cached);

      if (parsed?.data && Array.isArray(parsed.data)) {
        storiesStore.stories = parsed.data.map((s: any) => ({
          ...s,
          expiresAt: new Date(s.expiresAt),
          createdAt: new Date(s.createdAt),
          user: {
            ...s.user,
            createdAt: new Date(s.user.createdAt)
          }
        }));

        storiesStore.lastFetchTime = parsed.timestamp || 0;
        storiesStore.hasCompletedInitialFetch = true;
      }
    }
  } catch (e) {
    console.debug('[Stories] localStorage parse failed:', e);
  }

  storiesStore.hasInitialized = true;
};

initializeStoriesFromLocalStorage();

interface StoryViewerProps {
  story: Story;
  stories: Story[];
  currentIndex: number;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
  onDelete: (storyId: string) => void;
}

const StoryViewer: React.FC<StoryViewerProps> = ({
  story,
  stories,
  currentIndex,
  onNext,
  onPrev,
  onClose,
  onDelete,
}) => {
  const { user } = useAuth();
  const { cachedUrl: cachedMediaUrl } = useImageCache(story.mediaUrl);

  return (
    <div className="relative w-full h-96">
      <div className="absolute top-2 left-2 right-2 z-20 flex gap-1">
        {stories.map((_, index) => (
          <div
            key={index}
            className={`flex-1 h-1 rounded-full ${
              index <= currentIndex ? 'bg-white' : 'bg-white/30'
            }`}
          />
        ))}
      </div>

      <div className="absolute top-6 left-0 right-0 z-10 p-4 bg-gradient-to-b from-primary/90 to-transparent [.ultra_&]:from-black/90">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Avatar className="w-8 h-8">
              <AvatarImage src={story.user.avatar} />
              <AvatarFallback className="text-foreground">
                {story.user.name.charAt(0)}
              </AvatarFallback>
            </Avatar>

            <div>
              <p className="font-medium text-white">
                {story.user.name}
                {((story.user) as any)?.is_verified && (
                  <VerifiedBadge size={15} className="ml-1 align-middle" />
                )}
              </p>
              <p className="text-xs text-white/80">
                {new Date(story.createdAt).toLocaleString()}
              </p>
            </div>
          </div>

          {story.userId === user?.id && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onDelete(story.id)}
              className="text-white hover:bg-primary/40 [.ultra_&]:hover:bg-white/15"
            >
              <Trash2 className="w-4 h-4 text-white" />
            </Button>
          )}
        </div>
      </div>

      <div className="w-full h-full flex items-center justify-center">
        {story.mediaUrl ? (
          story.mediaType === 'image' ? (
            <img
              src={cachedMediaUrl}
              alt="Story"
              className="max-w-full max-h-full object-contain"
              loading="eager"
              decoding="async"
            />
          ) : (
            <video
              src={story.mediaUrl}
              controls
              className="max-w-full max-h-full object-contain"
              preload="metadata"
            />
          )
        ) : (
          <div className="text-center p-8">
            <p className="text-white text-lg">{story.content}</p>
          </div>
        )}
      </div>

      <div className="absolute inset-0 flex">
        <div className="flex-1 cursor-pointer" onClick={onPrev} />
        <div className="flex-1 cursor-pointer" onClick={onNext} />
      </div>

      {currentIndex > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="absolute left-2 top-1/2 -translate-y-1/2 text-white hover:bg-primary/40"
          onClick={onPrev}
        >
          <ChevronLeft className="w-4 h-4 text-white" />
        </Button>
      )}

      {currentIndex < stories.length - 1 && (
        <Button
          variant="ghost"
          size="sm"
          className="absolute right-2 top-1/2 -translate-y-1/2 text-white hover:bg-primary/40"
          onClick={onNext}
        >
          <ChevronRight className="w-4 h-4 text-white" />
        </Button>
      )}
    </div>
  );
};

const saveStoriesToLocalStorage = (stories: Story[]) => {
  try {
    localStorage.setItem(STORIES_CACHE_KEY, JSON.stringify({
      data: stories,
      timestamp: Date.now()
    }));
  } catch (e) {
    console.debug('[Stories] Failed to save to localStorage:', e);
  }
};

const StoryThumb: React.FC<{ src: string; name: string }> = ({ src, name }) => {
  const [err, setErr] = useState(false);
  const { cachedUrl } = useImageCache(src);

  useEffect(() => {
    setErr(false);
  }, [cachedUrl]);

  if (err) {
    return (
      <div className="w-full h-full bg-muted flex flex-col items-center justify-center">
        <WifiOff className="w-5 h-5 text-muted-foreground" />
      </div>
    );
  }

  return (
    <img
      src={cachedUrl}
      alt={`${name} story`}
      className="w-full h-full object-cover"
      onError={() => setErr(true)}
      loading="eager"
      decoding="async"
    />
  );
};

const StoriesSection: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();

  const [stories, setStories] = useState<Story[]>(storiesStore.stories);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [storyContent, setStoryContent] = useState('');
  const [composerMode, setComposerMode] = useState<'text' | 'photo'>('text');
  const [storyMedia, setStoryMedia] = useState<File | null>(null);
  const [storyPreview, setStoryPreview] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [viewingStories, setViewingStories] = useState<Story[] | null>(null);
  const [currentStoryIndex, setCurrentStoryIndex] = useState(0);

  const hasLoadedRef = useRef(false);

  useEffect(() => {
    if (hasLoadedRef.current) return;
    hasLoadedRef.current = true;

    const isCacheStale =
      Date.now() - storiesStore.lastFetchTime > STORIES_MIN_REFRESH_INTERVAL_MS;

    if (storiesStore.stories.length === 0 && !storiesStore.hasCompletedInitialFetch) {
      loadStories(false);
    } else if (isCacheStale) {
      loadStories(true);
    }

    const channel = supabase.channel('stories-updates').on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'stories'
    }, () => {
      loadStories(true);
    }).subscribe();

    const refreshSharedStory = () => { void loadStories(true); };
    window.addEventListener('story-created', refreshSharedStory);

    return () => {
      window.removeEventListener('story-created', refreshSharedStory);
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    storiesStore.stories = stories;
    saveStoriesToLocalStorage(stories);
  }, [stories]);

  const groupedStories = React.useMemo(() => {
    const grouped = stories.reduce((acc, story) => {
      const existingGroup = acc.find(group => group.userId === story.userId);

      if (existingGroup) {
        existingGroup.stories.push(story);

        if (story.createdAt > existingGroup.latestStory.createdAt) {
          existingGroup.latestStory = story;
        }
      } else {
        acc.push({
          userId: story.userId,
          user: story.user,
          stories: [story],
          latestStory: story
        });
      }

      return acc;
    }, [] as GroupedStory[]);

    grouped.sort((a, b) =>
      b.latestStory.createdAt.getTime() - a.latestStory.createdAt.getTime()
    );

    return grouped;
  }, [stories]);

  const loadStories = async (_silent = false) => {
    if (storiesStore.isFetching) {
      storiesStore.refreshRequested = true;
      return;
    }

    storiesStore.isFetching = true;

    try {
      const { data: storiesData, error: storiesError } = await supabase
        .from('stories')
        .select(`
          *,
          profiles!stories_user_id_fkey (
            id,
            name,
            username,
            email,
            avatar,
            created_at
          )
        `)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false });

      if (storiesError) {
        console.error('Error loading stories:', storiesError);

        if (storiesStore.stories.length === 0) {
          setStories([]);
        }

        return;
      }

      if (!storiesData || storiesData.length === 0) {
        setStories([]);
        storiesStore.stories = [];
        storiesStore.lastFetchTime = Date.now();
        storiesStore.hasCompletedInitialFetch = true;
        saveStoriesToLocalStorage([]);
        return;
      }

      const storiesWithProfiles = storiesData.map(story => {
        const profile = story.profiles;

        if (!profile) {
          console.warn('Profile not found for story:', story.id);
          return null;
        }

        return {
          id: story.id,
          userId: story.user_id,
          user: {
            id: profile.id,
            name: profile.name || 'Unknown User',
            username: profile.username || 'unknown',
            email: profile.email || '',
            photoURL: profile.avatar || '',
            avatar: profile.avatar || '',
            bio: '',
            followerCount: 0,
            followingCount: 0,
            profileViews: 0,
            createdAt: new Date(profile.created_at || new Date())
          },
          content: story.content || '',
          mediaUrl: story.media_url,
          sourcePostId: story.source_post_id || undefined,
          mediaType: story.media_type as 'image' | 'video',
          viewerCount: story.viewer_count || 0,
          expiresAt: new Date(story.expires_at),
          createdAt: new Date(story.created_at)
        };
      }).filter(Boolean) as Story[];

      setStories(storiesWithProfiles);
      storiesStore.stories = storiesWithProfiles;
      storiesStore.lastFetchTime = Date.now();
      storiesStore.hasCompletedInitialFetch = true;
      saveStoriesToLocalStorage(storiesWithProfiles);

      preloadStoriesMedia(storiesWithProfiles);
    } catch (error) {
      console.error('Error loading stories:', error);

      if (storiesStore.stories.length === 0) {
        setStories([]);
      }
    } finally {
      storiesStore.isFetching = false;
      storiesStore.hasCompletedInitialFetch = true;

      if (storiesStore.refreshRequested) {
        storiesStore.refreshRequested = false;
        void loadStories(true);
      }
    }
  };

  const [viewedStoryIds, setViewedStoryIds] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem('wizchat_viewed_stories');
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });

  const markStoriesViewed = (storyIds: string[]) => {
    setViewedStoryIds(prev => {
      const next = new Set(prev);
      storyIds.forEach(id => next.add(id));

      try {
        localStorage.setItem('wizchat_viewed_stories', JSON.stringify([...next]));
      } catch {}

      return next;
    });
  };

  const hasUnwatchedStory = (group: GroupedStory) => {
    return group.stories.some(s => !viewedStoryIds.has(s.id));
  };

  const viewStoryGroup = (storyGroup: GroupedStory) => {
    markStoriesViewed(storyGroup.stories.map(s => s.id));
    setViewingStories(storyGroup.stories);
    setCurrentStoryIndex(0);

    (async () => {
      try {
        const { data: { user: currentUser } } = await supabase.auth.getUser();
        if (!currentUser) return;

        const storiesToView = storyGroup.stories.filter(
          story => story.userId !== currentUser.id
        );

        for (const story of storiesToView) {
          const { data: existing } = await supabase
            .from('story_views')
            .select('id')
            .eq('story_id', story.id)
            .eq('user_id', currentUser.id)
            .maybeSingle();

          if (!existing) {
            await supabase.from('story_views').insert({
              story_id: story.id,
              user_id: currentUser.id
            });

            await supabase.from('stories').update({
              viewer_count: (story.viewerCount || 0) + 1
            }).eq('id', story.id);
          }
        }
      } catch (error) {
        console.debug('[Stories] Failed to record views (offline?):', error);
      }
    })();
  };

  const deleteStory = async (storyId: string) => {
    try {
      const { error } = await supabase
        .from('stories')
        .delete()
        .eq('id', storyId)
        .eq('user_id', user?.id);

      if (error) throw error;

      toast({
        title: 'Story Deleted',
        description: 'Your story has been deleted successfully.'
      });

      loadStories(true);
    } catch (error) {
      console.error('Error deleting story:', error);

      toast({
        title: 'Error',
        description: 'Failed to delete story.',
        variant: 'destructive'
      });
    }
  };

  const handleMediaSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];

    if (file) {
      const detectedMediaType = MediaService.getMediaType(file);

      if (detectedMediaType !== 'image') {
        toast({
          title: 'Invalid file type',
          description: 'Stories only support images while storage is being stabilized.',
          variant: 'destructive'
        });
        return;
      }

      setStoryMedia(file);
      setComposerMode('photo');

      const reader = new FileReader();
      reader.onload = () => setStoryPreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const removeMedia = () => {
    setStoryMedia(null);
    setStoryPreview(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    if (cameraInputRef.current) {
      cameraInputRef.current.value = '';
    }
  };

  const createStory = async () => {
    if (!storyContent.trim() && !storyMedia) return;

    setIsUploading(true);

    try {
      let mediaUrl = '';
      let finalMediaType: 'image' | 'video' = 'image';

      if (storyMedia) {
        const detectedType = MediaService.getMediaType(storyMedia);

        if (detectedType !== 'image') {
          throw new Error('Only image stories are allowed right now.');
        }

        mediaUrl = await MediaService.uploadStoryMedia(storyMedia);
        finalMediaType = 'image';
      }

      const { data: { user: currentUser } } = await supabase.auth.getUser();
      if (!currentUser) throw new Error('User not authenticated');

      const { error } = await supabase.from('stories').insert({
        user_id: currentUser.id,
        content: storyContent.trim(),
        media_url: mediaUrl,
        media_type: finalMediaType
      });

      if (error) throw error;

      setStoryContent('');
      setStoryMedia(null);
      setStoryPreview(null);
      setComposerMode('text');
      setShowCreateDialog(false);

      toast({
        title: 'Story Created!',
        description: 'Your story has been shared successfully.'
      });

      loadStories(true);
    } catch (error) {
      console.error('Error creating story:', error);

      toast({
        title: 'Error',
        description: 'Failed to create story. Please try again.',
        variant: 'destructive'
      });
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <>
      <div className="flex gap-3 px-4 py-3 overflow-x-auto bg-background/50 backdrop-blur-sm scrollbar-hide">

        {/* YOUR STORY CARD */}
        <button
          type="button"
          onClick={() => setShowCreateDialog(true)}
          className="relative flex-shrink-0 w-[100px] h-[155px] rounded-[28px] overflow-hidden bg-card border border-border/60 shadow-sm active:scale-[0.97] transition-transform text-left"
        >
          {user?.avatar ? (
            <img
              src={user.avatar}
              alt="Your profile"
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-muted flex items-center justify-center">
              <span className="text-4xl font-semibold text-foreground">
                {user?.name?.charAt(0) || 'Y'}
              </span>
            </div>
          )}

          <div className="absolute top-2.5 left-2.5 w-10 h-10 rounded-full border-[5px] border-white ring-[3px] ring-primary overflow-hidden bg-card shadow-lg">
            {user?.avatar ? (
              <img
                src={user.avatar}
                alt="Your avatar"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-primary text-white text-xs font-bold">
                {user?.name?.charAt(0) || 'Y'}
              </div>
            )}
          </div>

          <div className="absolute bottom-3 left-0 right-0 flex flex-col items-center gap-1">
            <span className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center border-[3px] border-white shadow-lg [.ultra_&]:bg-black [.ultra_&]:text-white">
              <Plus className="w-5 h-5 text-white" strokeWidth={3} />
            </span>
            <span className="text-white text-xs font-semibold drop-shadow-md">
              Your Story
            </span>
          </div>
        </button>

        {/* OTHER USERS' STORY CARDS */}
        {groupedStories.map(storyGroup => (
          <button
            type="button"
            key={storyGroup.userId}
            onClick={() => viewStoryGroup(storyGroup)}
            className="relative flex-shrink-0 w-[100px] h-[155px] rounded-[28px] overflow-hidden bg-muted shadow-sm border border-border/40 active:scale-[0.97] transition-transform text-left"
          >
            {storyGroup.latestStory.mediaUrl ? (
              storyGroup.latestStory.mediaType === 'image' ? (
                <div className="absolute inset-0">
                  <StoryThumb
                    src={storyGroup.latestStory.mediaUrl}
                    name={storyGroup.user.name}
                  />
                </div>
              ) : (
                <video
                  src={storyGroup.latestStory.mediaUrl}
                  className="absolute inset-0 w-full h-full object-cover"
                  muted
                  playsInline
                  preload="metadata"
                />
              )
            ) : (
              <div className="absolute inset-0 bg-muted flex items-center justify-center p-3">
                <p className="text-foreground text-sm font-semibold text-center line-clamp-5">
                  {storyGroup.latestStory.content || storyGroup.user.name}
                </p>
              </div>
            )}

            <div className="absolute top-2.5 left-2.5 w-10 h-10 rounded-full border-[5px] border-white ring-[3px] ring-primary overflow-hidden bg-card shadow-lg">
              {storyGroup.user.avatar ? (
                <img
                  src={storyGroup.user.avatar}
                  alt={storyGroup.user.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-primary text-white text-xs font-bold">
                  {storyGroup.user.name.charAt(0)}
                </div>
              )}
            </div>

            {hasUnwatchedStory(storyGroup) && (
              <span className="absolute top-3 right-3 w-3 h-3 rounded-full bg-primary border-[2px] border-white shadow" />
            )}

            {storyGroup.stories.length > 1 && (
              <span className="absolute top-8 right-2 bg-primary/90 text-white rounded-full text-[10px] px-1.5 py-0.5 flex items-center gap-1 [.ultra_&]:bg-black/85">
                <Eye className="w-3 h-3 text-white" />
                {storyGroup.stories.length}
              </span>
            )}

            <div className="absolute bottom-0 left-0 right-0 p-2.5">
              <p className="text-white text-xs font-semibold leading-tight truncate drop-shadow-md">
                {storyGroup.user.name}
                {((storyGroup.user) as any)?.is_verified && (
                  <VerifiedBadge size={12} className="ml-1 align-middle" />
                )}
              </p>
              <p className="text-white/90 text-[10px] truncate mt-0.5">
                @{storyGroup.user.username}
              </p>
            </div>
          </button>
        ))}

        {groupedStories.length === 0 && (
          <div className="flex items-center justify-center px-3">
            <p className="text-xs text-primary">
              No stories yet. Be the first to share!
            </p>
          </div>
        )}
      </div>

      {viewingStories && viewingStories.length > 0 && (
        <FullScreenStoryViewer
          stories={viewingStories}
          initialIndex={currentStoryIndex}
          onClose={() => setViewingStories(null)}
          onDelete={deleteStory}
          onStoriesUpdate={() => loadStories(true)}
        />
      )}

      <Dialog
        open={showCreateDialog}
        onOpenChange={(open) => {
          setShowCreateDialog(open);

          if (!open && !isUploading) {
            setStoryContent('');
            setStoryMedia(null);
            setStoryPreview(null);
            setComposerMode('text');
          }
        }}
      >
        <DialogContent className="!fixed !inset-0 !left-0 !top-0 !translate-x-0 !translate-y-0 w-screen h-[100dvh] max-w-none rounded-none border-0 p-0 bg-background text-foreground shadow-none overflow-hidden flex flex-col [&>button]:hidden sm:!inset-4 sm:!left-1/2 sm:!top-1/2 sm:!-translate-x-1/2 sm:!-translate-y-1/2 sm:w-[min(94vw,560px)] sm:h-[min(92dvh,820px)] sm:rounded-[32px] sm:border sm:border-border/60 sm:shadow-2xl">
          <div className="flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-4 border-b border-border/50">
            <div className="min-w-0">
              <DialogTitle className="text-lg font-semibold tracking-tight">
                Add status
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Share a moment with your people
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowCreateDialog(false)}
              className="w-10 h-10 rounded-full flex items-center justify-center bg-muted/70 hover:bg-muted active:scale-95 transition-all"
              aria-label="Close story composer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-5 pt-4 pb-3">
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-muted/70">
              <button
                type="button"
                onClick={() => {
                  setComposerMode('text');
                  setStoryMedia(null);
                  setStoryPreview(null);

                  if (fileInputRef.current) fileInputRef.current.value = '';
                  if (cameraInputRef.current) cameraInputRef.current.value = '';
                }}
                className={`flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-medium transition-all duration-200 ${
                  composerMode === 'text'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Type className="w-4 h-4" />
                Text
              </button>

              <button
                type="button"
                onClick={() => setComposerMode('photo')}
                className={`flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-medium transition-all duration-200 ${
                  composerMode === 'photo'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <ImagePlus className="w-4 h-4" />
                Photo
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-4">
            {composerMode === 'photo' ? (
              <div className="min-h-[260px] h-full max-h-[440px] rounded-[28px] overflow-hidden bg-muted/50 border border-border/50 relative flex items-center justify-center animate-in fade-in-0 duration-200">
                {storyPreview ? (
                  <>
                    <img
                      src={storyPreview}
                      alt="Story preview"
                      className="absolute inset-0 w-full h-full object-contain bg-black"
                    />

                    <div className="absolute top-3 right-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-10 h-10 rounded-full bg-black/45 text-white backdrop-blur-md flex items-center justify-center hover:bg-black/60 transition-colors"
                        aria-label="Change photo"
                      >
                        <ImagePlus className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={removeMedia}
                        className="w-10 h-10 rounded-full bg-black/45 text-white backdrop-blur-md flex items-center justify-center hover:bg-black/60 transition-colors"
                        aria-label="Remove photo"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="absolute bottom-3 left-3 right-3 rounded-2xl bg-black/40 backdrop-blur-md px-4 py-3">
                      <p className="text-white text-sm text-center">
                        {storyContent.trim() || 'Your photo status preview'}
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center text-center px-6 py-10">
                    <div className="w-20 h-20 rounded-[28px] bg-primary/10 text-primary flex items-center justify-center mb-4">
                      <ImagePlus className="w-9 h-9" strokeWidth={1.6} />
                    </div>

                    <p className="font-semibold text-base">Share a photo</p>

                    <p className="text-sm text-muted-foreground mt-1 max-w-[230px]">
                      Choose a moment from your gallery or take a new photo
                    </p>

                    <div className="flex flex-wrap justify-center gap-2 mt-6">
                      <Button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-full px-5"
                      >
                        <ImagePlus className="w-4 h-4 mr-2" />
                        Gallery
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => cameraInputRef.current?.click()}
                        className="rounded-full px-5 border-border/70"
                      >
                        <Camera className="w-4 h-4 mr-2" />
                        Camera
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="min-h-[260px] h-full max-h-[440px] rounded-[28px] overflow-hidden border border-border/50 bg-gradient-to-br from-primary/10 via-background to-primary/5 flex flex-col justify-center p-6 animate-in fade-in-0 duration-200">
                <div className="text-center text-xs font-medium tracking-wide text-muted-foreground uppercase mb-5">
                  Text status
                </div>

                <Textarea
                  placeholder="What's on your mind?"
                  value={storyContent}
                  onChange={e => setStoryContent(e.target.value)}
                  maxLength={700}
                  className="min-h-[180px] resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 text-center text-xl sm:text-2xl font-medium leading-relaxed placeholder:text-muted-foreground/60"
                />

                <p className="text-[11px] text-muted-foreground text-right mt-2">
                  {storyContent.length}/700
                </p>
              </div>
            )}

            {composerMode === 'photo' && storyPreview && (
              <div className="mt-4 animate-in fade-in-0 slide-in-from-bottom-2 duration-200">
                <Textarea
                  placeholder="Add a caption..."
                  value={storyContent}
                  onChange={e => setStoryContent(e.target.value)}
                  maxLength={300}
                  rows={2}
                  className="resize-none rounded-2xl border-border/60 bg-muted/30 focus-visible:ring-primary/30"
                />

                <p className="text-[11px] text-muted-foreground text-right mt-1">
                  {storyContent.length}/300
                </p>
              </div>
            )}

            {composerMode === 'photo' && (
              <div className="flex items-center gap-2 mt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-full border-border/70"
                >
                  <ImagePlus className="w-4 h-4 mr-2" />
                  Gallery
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => cameraInputRef.current?.click()}
                  className="rounded-full border-border/70"
                >
                  <Camera className="w-4 h-4 mr-2" />
                  Camera
                </Button>
              </div>
            )}
          </div>

          <div className="px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-border/50 bg-background/95 backdrop-blur-xl">
            <div className="flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-xs text-muted-foreground">
                  {composerMode === 'photo'
                    ? storyMedia
                      ? 'Photo ready to share'
                      : 'Choose a photo to continue'
                    : 'Your text status is ready when you are'}
                </p>
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreateDialog(false)}
                disabled={isUploading}
                className="rounded-full px-5 border-border/70"
              >
                Cancel
              </Button>

              <Button
                type="button"
                onClick={createStory}
                disabled={
                  isUploading ||
                  (composerMode === 'photo' ? !storyMedia : !storyContent.trim())
                }
                className="rounded-full px-5 min-w-[132px] shadow-sm transition-all active:scale-[0.97]"
              >
                {isUploading ? (
                  <>
                    <span className="w-4 h-4 mr-2 rounded-full border-2 border-current border-r-transparent animate-spin" />
                    Sharing
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4 mr-2" />
                    Share status
                  </>
                )}
              </Button>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleMediaSelect}
            className="hidden"
          />

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleMediaSelect}
            className="hidden"
          />
        </DialogContent>
      </Dialog>
    </>
  );
};

export default StoriesSection;
