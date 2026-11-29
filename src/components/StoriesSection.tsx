
import VerifiedBadge from '@/components/VerifiedBadge';
import React, { useState, useEffect, useRef } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Plus, Eye, Camera, X, Edit, Trash2, ChevronLeft, ChevronRight, WifiOff } from 'lucide-react';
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

// =============================================
// PERSISTENT IN-MEMORY STORE
// =============================================
const STORIES_CACHE_KEY = 'wizchat_stories_cache';
const STORIES_MIN_REFRESH_INTERVAL_MS = 2 * 60 * 1000;

const storiesStore = {
  stories: [] as Story[],
  lastFetchTime: 0,
  hasInitialized: false,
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
        console.debug('[Stories] Restored from localStorage:', storiesStore.stories.length);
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

      <div className="absolute top-6 left-0 right-0 z-10 p-4 bg-gradient-to-b from-black/50 to-transparent">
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
              <p className="text-xs text-white/70">
                {new Date(story.createdAt).toLocaleString()}
              </p>
            </div>
          </div>

          {story.userId === user?.id && (
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onDelete(story.id)}
                className="text-white hover:bg-white/20"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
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
          className="absolute left-2 top-1/2 transform -translate-y-1/2 text-white hover:bg-white/20"
          onClick={onPrev}
        >
          <ChevronLeft className="w-4 h-4" />
        </Button>
      )}

      {currentIndex < stories.length - 1 && (
        <Button
          variant="ghost"
          size="sm"
          className="absolute right-2 top-1/2 transform -translate-y-1/2 text-white hover:bg-white/20"
          onClick={onNext}
        >
          <ChevronRight className="w-4 h-4" />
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

// Story thumbnail with image caching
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
  const [loading, setLoading] = useState(storiesStore.stories.length === 0);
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

    const now = Date.now();
    const timeSinceLastFetch = now - storiesStore.lastFetchTime;
    const isCacheStale = timeSinceLastFetch > STORIES_MIN_REFRESH_INTERVAL_MS;

    if (storiesStore.stories.length > 0 && !isCacheStale) {
      console.debug('[Stories] Using cached stories, skipping fetch');
      setLoading(false);
    } else {
      loadStories(storiesStore.stories.length > 0);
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
    try {
      if (!silent) {
        setLoading(true);
      }

      console.log('Loading stories...');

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
        console.log('No stories found');
        setStories([]);
        storiesStore.stories = [];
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

      console.log('Stories loaded:', storiesWithProfiles.length);

      setStories(storiesWithProfiles);
      storiesStore.stories = storiesWithProfiles;
      storiesStore.lastFetchTime = Date.now();
      saveStoriesToLocalStorage(storiesWithProfiles);

      preloadStoriesMedia(storiesWithProfiles);
    } catch (error) {
      console.error('Error loading stories:', error);
      if (storiesStore.stories.length === 0) {
        setStories([]);
      }
    } finally {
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

  const nextStory = () => {
    if (viewingStories && currentStoryIndex < viewingStories.length - 1) {
      setCurrentStoryIndex(currentStoryIndex + 1);
    }
  };

  const prevStory = () => {
    if (currentStoryIndex > 0) {
      setCurrentStoryIndex(currentStoryIndex - 1);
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

  // Rectangular loading placeholders
  if (loading && stories.length === 0) {
    return (
      <div className="flex gap-3 px-4 py-3 overflow-x-auto">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="flex-shrink-0">
            <div className="w-[100px] h-[155px] rounded-2xl bg-muted animate-pulse" />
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
          className="relative flex-shrink-0 w-[100px] h-[155px] rounded-2xl overflow-hidden bg-card border border-border/60 shadow-sm active:scale-[0.97] transition-transform text-left"
        >
          {user?.avatar ? (
            <img
              src={user.avatar}
              alt="Your profile"
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-primary/20 via-muted to-primary/10 flex items-center justify-center">
              <span className="text-4xl font-semibold text-muted-foreground">
                {user?.name?.charAt(0) || 'Y'}
              </span>
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />

          <div className="absolute top-2 left-2 w-8 h-8 rounded-full border-2 border-white overflow-hidden bg-card shadow-md">
            {user?.avatar ? (
              <img
                src={user.avatar}
                alt="Your avatar"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-muted text-foreground text-xs font-bold">
                {user?.name?.charAt(0) || 'Y'}
              </div>
            )}
          </div>

          <div className="absolute bottom-3 left-0 right-0 flex flex-col items-center gap-1">
            <span className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center border-[3px] border-background shadow-lg">
              <Plus className="w-5 h-5" strokeWidth={2.8} />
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
            className="relative flex-shrink-0 w-[100px] h-[155px] rounded-2xl overflow-hidden bg-muted shadow-sm border border-border/40 active:scale-[0.97] transition-transform text-left"
          >
            {/* Story background */}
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
              <div className="absolute inset-0 bg-gradient-to-br from-primary/80 via-primary/50 to-muted flex items-center justify-center p-3">
                <p className="text-white text-sm font-semibold text-center line-clamp-5">
                  {storyGroup.latestStory.content || storyGroup.user.name}
                </p>
              </div>
            )}

            {/* Readability gradient */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/15 pointer-events-none" />

            {/* Small profile picture */}
            <div className="absolute top-2 left-2 w-8 h-8 rounded-full border-2 border-white overflow-hidden bg-card shadow-md">
              {storyGroup.user.avatar ? (
                <img
                  src={storyGroup.user.avatar}
                  alt={storyGroup.user.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-muted text-foreground text-xs font-bold">
                  {storyGroup.user.name.charAt(0)}
                </div>
              )}
            </div>

            {/* Unwatched indicator */}
            {hasUnwatchedStory(storyGroup) && (
              <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-primary border-2 border-white shadow" />
            )}

            {/* Story count */}
            {storyGroup.stories.length > 1 && (
              <span className="absolute top-2 right-2 mt-4 bg-black/45 backdrop-blur-sm text-white rounded-full text-[10px] px-1.5 py-0.5 flex items-center gap-1">
                <Eye className="w-3 h-3" />
                {storyGroup.stories.length}
              </span>
            )}

            {/* Username */}
            <div className="absolute bottom-0 left-0 right-0 p-2.5">
              <p className="text-white text-xs font-semibold leading-tight truncate drop-shadow-md">
                {storyGroup.user.name}
                {((storyGroup.user) as any)?.is_verified && (
                  <VerifiedBadge size={12} className="ml-1 align-middle" />
                )}
              </p>
              <p className="text-white/75 text-[10px] truncate mt-0.5">
                @{storyGroup.user.username}
              </p>
            </div>
          </button>
        ))}

        {groupedStories.length === 0 && (
          <div className="flex items-center justify-center px-3">
            <p className="text-xs text-muted-foreground">
              No stories yet. Be the first to share!
            </p>
          </div>
        )}
      </div>

      {/* FULL SCREEN STORY VIEWER */}
      {viewingStories && viewingStories.length > 0 && (
        <FullScreenStoryViewer
          stories={viewingStories}
          initialIndex={currentStoryIndex}
          onClose={() => setViewingStories(null)}
          onDelete={deleteStory}
          onStoriesUpdate={() => loadStories(true)}
        />
      )}

      {/* CREATE STORY DIALOG */}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent className="max-w-md backdrop-blur-md bg-card border-green-500/30">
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
                    className="w-full h-60 object-cover rounded-lg"
                  />
                ) : (
                  <video
                    src={storyPreview}
                    controls
                    className="w-full h-60 rounded-lg"
                  />
                )}

                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="absolute top-2 right-2"
                  onClick={removeMedia}
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            )}

            <Textarea
              placeholder="Add text to your story..."
              value={storyContent}
              onChange={e => setStoryContent(e.target.value)}
              className="min-h-[80px] text-foreground"
            />

            <div className="flex space-x-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="text-foreground"
              >
                <Camera className="w-4 h-4 mr-2" />
                Photo
              </Button>
            </div>

            <div className="flex justify-end space-x-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreateDialog(false)}
                className="text-foreground"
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
