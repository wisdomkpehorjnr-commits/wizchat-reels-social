import VerifiedBadge from '@/components/VerifiedBadge';
import React, { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Plus, Eye, Camera, X, Trash2, ChevronLeft, ChevronRight, WifiOff } from 'lucide-react';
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
  const [groupedStories, setGroupedStories] = useState<GroupedStory[]>([]);
  const [loading, setLoading] = useState(
    storiesStore.stories.length === 0 && !storiesStore.hasCompletedInitialFetch
  );
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [storyContent, setStoryContent] = useState('');
  const [storyMedia, setStoryMedia] = useState<File | null>(null);
  const [storyPreview, setStoryPreview] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [viewingStories, setViewingStories] = useState<Story[] | null>(null);
  const [currentStoryIndex, setCurrentStoryIndex] = useState(0);

  const hasLoadedRef = useRef(false);

  useEffect(() => {
    if (hasLoadedRef.current) return;
    hasLoadedRef.current = true;

    const isCacheStale =
      Date.now() - storiesStore.lastFetchTime > STORIES_MIN_REFRESH_INTERVAL_MS;

    if (storiesStore.stories.length === 0 && !storiesStore.hasCompletedInitialFetch) {
      // No usable cache yet: show the initial skeleton while fetching.
      loadStories(false);
    } else if (isCacheStale) {
      // Keep cached stories visible and refresh them silently.
      loadStories(true);
    } else {
      setLoading(false);
    }

    const channel = supabase.channel('stories-updates').on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'stories'
    }, () => {
      loadStories(true);
    }).subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    storiesStore.stories = stories;
    saveStoriesToLocalStorage(stories);
  }, [stories]);

  useEffect(() => {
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

    setGroupedStories(grouped);
  }, [stories]);

  const loadStories = async (silent = false) => {
    // Prevent duplicate requests from remounts, realtime events, and actions.
    if (storiesStore.isFetching) return;

    storiesStore.isFetching = true;

    try {
      if (!silent && storiesStore.stories.length === 0) {
        setLoading(true);
      }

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
      setLoading(false);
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
      setMediaType('image');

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

  if (loading && stories.length === 0) {
    return (
      <div className="flex gap-3 px-4 py-3 overflow-x-auto">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="flex-shrink-0">
            <div className="w-[100px] h-[155px] rounded-3xl bg-muted animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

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

          {/* Bold profile photo ring */}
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

            {/* Bold profile photo ring */}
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

      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent className="max-w-md backdrop-blur-md bg-card border-primary/40">
          <DialogHeader>
            <DialogTitle className="text-foreground">Create Story</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {storyPreview && (
              <div className="relative">
                {mediaType === 'image' ? (
                  <img
                    src={storyPreview}
                    alt="Story preview"
                    className="w-full h-60 object-cover rounded-2xl"
                  />
                ) : (
                  <video
                    src={storyPreview}
                    controls
                    className="w-full h-60 rounded-2xl"
                  />
                )}

                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="absolute top-2 right-2"
                  onClick={removeMedia}
                >
                  <X className="w-4 h-4 text-white" />
                </Button>
              </div>
            )}

            <Textarea
              placeholder="Add text to your story..."
              value={storyContent}
              onChange={e => setStoryContent(e.target.value)}
              className="min-h-[80px] text-foreground placeholder:text-muted-foreground"
            />

            <div className="flex space-x-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="text-foreground border-primary/40"
              >
                <Camera className="w-4 h-4 mr-2 text-primary" />
                Photo
              </Button>
            </div>

            <div className="flex justify-end space-x-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreateDialog(false)}
                className="text-foreground border-primary/40"
              >
                Cancel
              </Button>

              <Button
                onClick={createStory}
                disabled={isUploading || (!storyContent.trim() && !storyMedia)}
              >
                {isUploading ? 'Sharing...' : 'Share Story'}
              </Button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleMediaSelect}
              className="hidden"
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default StoriesSection;
