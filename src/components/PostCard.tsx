
import { useMemo, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import FbPostActions from '@/components/FbPostActions';
import AutoPlayVideo from '@/components/AutoPlayVideo';
import { Card, CardContent } from '@/components/ui/card';
import { formatDistanceToNow } from 'date-fns';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MoreVertical, Trash2, Download, Pin, Send, ImageOff, Heart, CornerDownRight, Edit, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { dataService } from '@/services/dataService';
import { useToast } from '@/hooks/use-toast';
import ClickableUserInfo from './ClickableUserInfo';
import ConfirmationDialog from './ui/confirmation-dialog';
import { useDownload } from '@/hooks/useDownload';
import ImageModal from './ImageModal';
import ThemeAwareDialog from './ThemeAwareDialog';
import ReadMoreText from './ReadMoreText';
import { supabase } from '@/integrations/supabase/client';
import { ScrollArea } from '@/components/ui/scroll-area';
import ShareBoard from './ShareBoard';
import PremiumCodeVerification from './PremiumCodeVerification';
import { useImageCache } from '@/hooks/useImageCache';
import PostStreakView from './PostStreakView';
import { PostImageGrid, PostImageGallery } from './PostImageGrid';
import { useIsMobile } from '@/hooks/use-mobile';
import streakLogo from '@/assets/wizchat-streak-logo.png';
import { getPostTextPresentation } from '@/lib/postTextStyle';

interface PostCardProps {
  post: any;
  onPostUpdate: () => void;
  streakMode?: boolean;
  streakFooterHeight?: number;
  autoPlayVideo?: boolean;
}

// Offline-aware image component with automatic caching
interface OfflineAwareImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  wrapperClassName?: string;
}

const loadedImagesSet = new Set<string>();
const failedImagesSet = new Set<string>();

export function OfflineAwareImage({
  src,
  alt,
  className = '',
  wrapperClassName,
  ...props
}: OfflineAwareImageProps) {
  const alreadyLoaded = loadedImagesSet.has(src);
  const alreadyFailedOffline = failedImagesSet.has(src) && !navigator.onLine;
  const [hasError, setHasError] = useState(alreadyFailedOffline);
  const [isLoaded, setIsLoaded] = useState(alreadyLoaded);
  const [retryKey, setRetryKey] = useState(0);
  const { cachedUrl } = useImageCache(src);
  const displayUrl = cachedUrl || src;

  useEffect(() => {
    setHasError(false);
  }, [displayUrl]);

  useEffect(() => {
    if (navigator.onLine && failedImagesSet.has(src)) {
      failedImagesSet.delete(src);
      setHasError(false);
      setRetryKey(prev => prev + 1);
    }
  }, [src]);

  useEffect(() => {
    const handleOnline = () => {
      failedImagesSet.delete(src);
      setHasError(false);
      setRetryKey(prev => prev + 1);
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [src]);

  const [attempts, setAttempts] = useState(0);

  const handleError = () => {
    if (navigator.onLine) {
      if (attempts < 6) {
        const next = attempts + 1;
        setAttempts(next);
        setTimeout(() => setRetryKey(k => k + 1), 400 * next);
      }
      return;
    }

    failedImagesSet.add(src);
    setHasError(true);
  };

  if (hasError && !navigator.onLine) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-muted/30 backdrop-blur-xl border border-border/50 rounded-lg ${className}`}
        style={{ minHeight: '200px', aspectRatio: '16/9' }}
      >
        <div className="p-6 text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-muted/50 backdrop-blur-sm flex items-center justify-center">
            <ImageOff className="w-8 h-8 text-muted-foreground/70" />
          </div>
          <p className="text-sm font-medium text-muted-foreground">
            Image not available offline
          </p>
          <p className="text-xs text-muted-foreground/70 mt-1">
            Connect to view this content
          </p>
        </div>
      </div>
    );
  }

  if (alreadyLoaded && attempts === 0) {
    return (
      <img
        key={`${src}-${retryKey}`}
        src={displayUrl}
        alt=""
        className={className}
        loading="eager"
        decoding="sync"
        onLoad={() => {
          loadedImagesSet.add(src);
          failedImagesSet.delete(src);
          setIsLoaded(true);
        }}
        onError={handleError}
        {...props}
      />
    );
  }

  return (
    <div
      className={`relative ${wrapperClassName || ''}`}
      style={wrapperClassName ? undefined : { minHeight: '200px' }}
    >
      <div className={`absolute inset-0 flex items-center justify-center bg-muted/40 transition-opacity ${isLoaded ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
        <span className="h-4 w-4 rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground/70 animate-spin" />
      </div>
      <img
        key={`${src}-${retryKey}`}
        src={displayUrl}
        alt=""
        className={className}
        loading="eager"
        decoding="sync"
        style={{ opacity: isLoaded ? 1 : 0, transition: 'opacity 0.15s ease-in' }}
        onLoad={() => {
          loadedImagesSet.add(src);
          failedImagesSet.delete(src);
          setIsLoaded(true);
        }}
        onError={handleError}
        {...props}
      />
    </div>
  );
}

type LazyVideoProps = {
  videoUrl: string;
  posterUrl?: string;
  onLongPressStart?: () => void;
  onLongPressEnd?: () => void;
};

function LazyVideo({
  videoUrl,
  posterUrl,
  onLongPressStart,
  onLongPressEnd,
}: LazyVideoProps) {
  const [shouldLoad, setShouldLoad] = useState(false);

  return (
    <div className="mt-2 rounded-lg overflow-hidden relative">
      {!shouldLoad ? (
        <button
          type="button"
          onClick={() => setShouldLoad(true)}
          className="group relative block w-full"
          aria-label="Tap to load video"
          onTouchStart={onLongPressStart}
          onTouchEnd={onLongPressEnd}
          onMouseDown={onLongPressStart}
          onMouseUp={onLongPressEnd}
          onMouseLeave={onLongPressEnd}
        >
          <div
            className="w-full max-h-96 aspect-video bg-muted flex items-center justify-center"
            style={posterUrl ? {
              backgroundImage: `url(${posterUrl})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            } : undefined}
          />
          <div className="absolute inset-0 bg-background/40 group-hover:bg-background/50 transition-colors flex items-center justify-center">
            <div className="rounded-full bg-background/80 text-foreground px-4 py-2 text-sm font-medium border">
              Tap to play
            </div>
          </div>
        </button>
      ) : (
        <video
          src={videoUrl}
          controls
          className="w-full max-h-96 rounded-lg"
          preload="none"
          poster={posterUrl}
          style={{ WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
        >
          Your browser does not support the video tag.
        </video>
      )}
    </div>
  );
}

const PostCard = ({
  post,
  onPostUpdate,
  streakMode = false,
  streakFooterHeight,
  autoPlayVideo = false,
}: PostCardProps) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [showCommentModal, setShowCommentModal] = useState(false);
  const [newComment, setNewComment] = useState('');

  const initialLikes = useMemo(
    () => (Array.isArray(post.likes) ? post.likes : []),
    [post.likes]
  );

  const initialLikeCount = useMemo(
    () => (typeof post.likeCount === 'number' ? post.likeCount : initialLikes.length),
    [post.likeCount, initialLikes.length]
  );

  const initialIsLiked = useMemo(() => !!post.isLiked, [post.isLiked]);

  const [isLiked, setIsLiked] = useState(initialIsLiked);
  const [likeCount, setLikeCount] = useState(initialLikeCount);
  const [isEditing, setIsEditing] = useState(false);
  const [editedContent, setEditedContent] = useState(post.content);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [longPressTimer, setLongPressTimer] = useState<ReturnType<typeof setTimeout> | null>(null);
  const [longPressProgress, setLongPressProgress] = useState(0);
  const { downloadMedia } = useDownload();
  const [showPinDialog, setShowPinDialog] = useState(false);
  const [comments, setComments] = useState<any[]>(post.comments || []);
  const [loadingComments, setLoadingComments] = useState(false);
  const [postingComment, setPostingComment] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [showShareBoard, setShowShareBoard] = useState(false);
  const [showPinPremium, setShowPinPremium] = useState(false);

  // Resolve the author ID from the possible post data shapes.
  const authorId =
    post.userId ||
    post.user_id ||
    post.user?.id ||
    post.user?.userId ||
    post.user?.user_id ||
    post.authorId ||
    post.author_id;

  const isOwnPost = !!user?.id && user.id === authorId;

  const [isFollowingAuthor, setIsFollowingAuthor] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);

  // Check the existing follows table for this author.
  useEffect(() => {
    let cancelled = false;

    const checkFollowStatus = async () => {
      if (!user?.id || !authorId || isOwnPost || streakMode) {
        setIsFollowingAuthor(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .from('follows')
          .select('following_id')
          .eq('follower_id', user.id)
          .eq('following_id', authorId)
          .maybeSingle();

        if (error) throw error;

        if (!cancelled) {
          setIsFollowingAuthor(!!data);
        }
      } catch (error) {
        console.error('Unable to check follow status:', error);
      }
    };

    void checkFollowStatus();

    return () => {
      cancelled = true;
    };
  }, [user?.id, authorId, isOwnPost, streakMode]);

  const handleFollowAuthor = async () => {
    if (!user?.id || !authorId || isOwnPost || followLoading || isFollowingAuthor) {
      return;
    }

    setFollowLoading(true);

    try {
      const { error } = await supabase
        .from('follows')
        .insert({
          follower_id: user.id,
          following_id: authorId,
        });

      if (error && error.code !== '23505') {
        throw error;
      }

      setIsFollowingAuthor(true);

      toast({
        title: 'Following',
        description: `You are now following ${post.user?.name || 'this user'}.`,
      });
    } catch (error) {
      console.error('Unable to follow user:', error);

      toast({
        title: "Couldn't follow user",
        description: 'Please check your connection and try again.',
        variant: 'destructive',
      });
    } finally {
      setFollowLoading(false);
    }
  };

  // Keep like UI in sync with incoming post props.
  useEffect(() => {
    setIsLiked(initialIsLiked);
    setLikeCount(initialLikeCount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id, initialIsLiked, initialLikeCount]);

  useEffect(() => {
    if (post.comments && Array.isArray(post.comments)) {
      setComments(post.comments);
    }
  }, [post.id, post.comments]);

  useEffect(() => {
    if (!showCommentModal) return;

    loadComments();

    const channel = supabase
      .channel(`post_comments:${post.id}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'comments',
        filter: `post_id=eq.${post.id}`,
      }, () => {
        loadComments();
      })
      .on('postgres_changes', {
        event: 'DELETE',
        schema: 'public',
        table: 'comments',
        filter: `post_id=eq.${post.id}`,
      }, () => {
        loadComments();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showCommentModal, post.id]);

  const loadComments = async () => {
    setLoadingComments(true);

    try {
      const { data: rows, error } = await supabase
        .from('comments')
        .select(`
          id, content, created_at, user_id, parent_id, post_id,
          user:user_id (id, name, username, email, avatar),
          comment_likes (user_id)
        `)
        .eq('post_id', post.id)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const list = (rows || []).map((c: any) => ({
        id: c.id,
        content: c.content,
        createdAt: c.created_at,
        userId: c.user_id,
        parentId: c.parent_id,
        user: c.user
          ? {
              id: c.user.id,
              name: c.user.name,
              username: c.user.username,
              email: c.user.email,
              avatar: c.user.avatar,
              photoURL: c.user.avatar,
            }
          : null,
        likes: (c.comment_likes || []).map((l: any) => l.user_id),
        likesCount: (c.comment_likes || []).length,
        isLiked: !!(c.comment_likes || []).find((l: any) => l.user_id === user?.id),
        replies: [] as any[],
      }));

      const map = new Map(list.map((c) => [c.id, c]));
      const roots: any[] = [];

      list.forEach((c) => {
        const parent = c.parentId ? map.get(c.parentId) : undefined;

        if (parent) {
          parent.replies.push(c);
        } else {
          roots.push(c);
        }
      });

      setComments(roots);
    } catch (error) {
      console.error('Error loading comments:', error);
    } finally {
      setLoadingComments(false);
    }
  };

  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  const toggleCommentLike = async (commentId: string, liked: boolean) => {
    if (!user) return;

    const update = (arr: any[]): any[] => arr.map((c) => {
      if (c.id === commentId) {
        return {
          ...c,
          isLiked: !liked,
          likesCount: liked ? Math.max(0, c.likesCount - 1) : c.likesCount + 1,
        };
      }

      if (c.replies?.length) {
        return { ...c, replies: update(c.replies) };
      }

      return c;
    });

    setComments(prev => update(prev));

    try {
      if (liked) {
        const { error } = await supabase
          .from('comment_likes')
          .delete()
          .eq('comment_id', commentId)
          .eq('user_id', user.id);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('comment_likes')
          .insert({ comment_id: commentId, user_id: user.id });

        if (error) throw error;
      }
    } catch (error) {
      console.error('toggle comment like failed', error);
      setComments(prev => update(prev));
    }
  };

  const submitReply = async (parentId: string) => {
    if (!user || !replyText.trim()) return;

    try {
      const { error } = await supabase
        .from('comments')
        .insert({
          post_id: post.id,
          user_id: user.id,
          content: replyText.trim(),
          parent_id: parentId,
        });

      if (error) throw error;

      setReplyText('');
      setReplyingTo(null);
      await loadComments();
    } catch (error) {
      console.error('reply failed', error);

      toast({
        title: 'Error',
        description: 'Failed to post reply',
        variant: 'destructive',
      });
    }
  };

  const deleteComment = async (commentId: string) => {
    if (!user) return;

    try {
      const { error } = await supabase
        .from('comments')
        .delete()
        .eq('id', commentId)
        .eq('user_id', user.id);

      if (error) throw error;

      await loadComments();
    } catch (error) {
      console.error('delete comment failed', error);

      toast({
        title: 'Error',
        description: 'Failed to delete comment',
        variant: 'destructive',
      });
    }
  };

  const handleLikePost = async () => {
    if (!user) return;

    try {
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.frequency.value = isLiked ? 200 : 400;
      oscillator.type = 'sine';

      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.2);

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.2);
    } catch {
      console.log('Audio not available');
    }

    setIsAnimating(true);
    setTimeout(() => setIsAnimating(false), 600);

    const wasLiked = isLiked;
    const newLiked = !wasLiked;
    const newCount = wasLiked ? Math.max(0, likeCount - 1) : likeCount + 1;

    setIsLiked(newLiked);
    setLikeCount(newCount);

    try {
      window.dispatchEvent(new CustomEvent('post-like-changed', {
        detail: {
          postId: post.id,
          isLiked: newLiked,
          likeCount: newCount,
          userId: user.id,
        },
      }));
    } catch {}

    try {
      await dataService.likePost(post.id);
    } catch (error) {
      setIsLiked(wasLiked);
      setLikeCount(likeCount);

      try {
        window.dispatchEvent(new CustomEvent('post-like-changed', {
          detail: {
            postId: post.id,
            isLiked: wasLiked,
            likeCount,
            userId: user.id,
          },
        }));
      } catch {}

      console.error('Error liking post:', error);

      toast({
        title: 'Like queued',
        description: 'Your like count will be updated once you are connected',
      });
    }
  };

  const handleAddComment = async () => {
    if (!newComment.trim() || !user) return;

    setPostingComment(true);

    try {
      await dataService.createComment(post.id, newComment.trim());
      setNewComment('');
      await loadComments();

      toast({
        title: 'Success',
        description: 'Comment posted successfully',
      });
    } catch (error) {
      console.error('Error creating comment:', error);

      toast({
        title: 'Error',
        description: 'Failed to add comment',
        variant: 'destructive',
      });
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeletePost = async () => {
    try {
      await dataService.deletePost(post.id);
      onPostUpdate();

      toast({
        title: 'Success',
        description: 'Post deleted successfully',
      });
    } catch (error) {
      console.error('Error deleting post:', error);

      toast({
        title: 'Error',
        description: 'Failed to delete post',
        variant: 'destructive',
      });
    }
  };

  const [showDownloadConfirm, setShowDownloadConfirm] = useState(false);
  const [showStreak, setShowStreak] = useState(false);
  const isMobile = useIsMobile();
  const [downloadUrl, setDownloadUrl] = useState('');
  const [isVideoDownload, setIsVideoDownload] = useState(false);
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imageModalSrc, setImageModalSrc] = useState('');
  const [galleryIndex, setGalleryIndex] = useState<number | null>(null);

  const imageCount = Array.isArray(post.imageUrls) && post.imageUrls.length > 0
    ? post.imageUrls.length
    : (post.imageUrl ? 1 : 0);

  const handleLongPressStart = (mediaUrl: string, isVideo: boolean) => {
    if (streakMode) return;

    setLongPressProgress(0);
    const startTime = Date.now();

    const progressInterval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min((elapsed / 4000) * 100, 100);
      setLongPressProgress(progress);

      if (elapsed >= 4000) {
        clearInterval(progressInterval);
      }
    }, 50);

    const timer = setTimeout(() => {
      setDownloadUrl(mediaUrl);
      setIsVideoDownload(isVideo);
      setShowDownloadConfirm(true);
      clearInterval(progressInterval);
      setLongPressProgress(100);
    }, 4000);

    setLongPressTimer(timer);
  };

  const handleDownloadConfirm = () => {
    const extension = isVideoDownload ? '.mp4' : '.jpg';
    downloadMedia(downloadUrl, `wizchat_media_${post.id}${extension}`);
    setShowDownloadConfirm(false);
  };

  const handleLongPressEnd = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      setLongPressTimer(null);
    }

    setLongPressProgress(0);
  };

  const handleUpdatePost = async () => {
    try {
      await dataService.updatePost(post.id, { content: editedContent });
      setIsEditing(false);
      onPostUpdate();

      toast({
        title: 'Success',
        description: 'Post updated successfully',
      });
    } catch (error) {
      console.error('Error updating post:', error);

      toast({
        title: 'Error',
        description: 'Failed to update post',
        variant: 'destructive',
      });
    }
  };

  const isOptimistic = String(post.id).startsWith('temp-');

  return (
    <>
      <Card
        className={`w-full rounded-2xl overflow-hidden border-border/60 bg-card text-card-foreground shadow-sm ${isOptimistic ? 'opacity-75 animate-pulse' : ''}`}
        data-post-id={streakMode ? undefined : post.id}
      >
        <CardContent className="p-0">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-3">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div className="min-w-0 flex-1">
                <ClickableUserInfo
                  user={post.user}
                  showAvatar={true}
                  showName={true}
                  avatarSize="w-9 h-9"
                />
              </div>

              {Boolean(user?.id && authorId && !isOwnPost && !streakMode) && (
                <Button
                  type="button"
                  size="sm"
                  variant={isFollowingAuthor ? "outline" : "default"}
                  disabled={followLoading || isFollowingAuthor}
                  onClick={handleFollowAuthor}
                  className={`h-8 shrink-0 rounded-full px-3 text-xs font-bold transition-all active:scale-95 ${
                    isFollowingAuthor
                      ? 'border-border/70 bg-muted/60 text-muted-foreground'
                      : 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90'
                  }`}
                >
                  {followLoading ? (
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current/30 border-t-current" />
                  ) : isFollowingAuthor ? (
                    'Following'
                  ) : (
                    'Follow'
                  )}
                </Button>
              )}
            </div>

            <div className="flex shrink-0 items-center space-x-2">
              {isOptimistic && (
                <div className="flex items-center space-x-1 text-xs text-muted-foreground">
                  <div className="animate-spin rounded-full h-3 w-3 border-b border-primary" />
                  <span>Posting...</span>
                </div>
              )}

              <span className="text-xs text-muted-foreground">
                {formatDistanceToNow(post.createdAt, { addSuffix: true })}
              </span>

              {user?.id === post.userId && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" className="h-8 w-8 p-0">
                      <span className="sr-only">Open menu</span>
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>

                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => setShowPinDialog(true)}>
                      <Pin className="mr-2 h-4 w-4" />
                      Pin Post
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setIsEditing(true)}>
                      <Edit className="mr-2 h-4 w-4" />
                      Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setShowDeleteConfirm(true)}>
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>

          {/* Content */}
          {isEditing ? (
            <div className="px-4 pb-3">
              <Textarea
                value={editedContent}
                onChange={(e) => setEditedContent(e.target.value)}
                className="bg-background text-foreground"
              />
              <div className="flex justify-end mt-2 gap-2">
                <Button variant="ghost" size="sm" onClick={() => setIsEditing(false)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={handleUpdatePost}>
                  Save
                </Button>
              </div>
            </div>
          ) : (
            <div>
              {post.content && (
                <div
                  className={post.mediaType === 'text' && !post.imageUrl && !(post.imageUrls?.length) && !post.videoUrl
                    ? 'post-text-glass mx-3 mb-3 flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl p-5 sm:mx-4 sm:p-7'
                    : 'px-4 pb-3'}
                  style={post.mediaType === 'text' && !post.imageUrl && !(post.imageUrls?.length) && !post.videoUrl
                    ? { ...getPostTextPresentation(post.textStyle) }
                    : undefined}
                >
                  <ReadMoreText
                    text={post.content}
                    maxLength={isMobile ? 140 : 250}
                    className={`text-sm ${post.textStyle?.textColor ? '' : 'text-foreground'} ${post.textStyle?.textAlign === 'center' ? 'text-center' : post.textStyle?.textAlign === 'right' ? 'text-right' : post.textStyle?.textAlign === 'justify' ? 'text-justify' : ''}`}
                  />
                </div>
              )}

              {/* Media content */}
              {(() => {
                const imgs: string[] = Array.isArray(post.imageUrls) && post.imageUrls.length > 0
                  ? post.imageUrls
                  : (post.imageUrl ? [post.imageUrl] : []);

                if (imgs.length === 0) return null;

                if (imgs.length === 1) {
                  const img = imgs[0];

                  return (
                    <div className="overflow-hidden bg-muted">
                      <OfflineAwareImage
                        src={img}
                        alt="Post image"
                        className={`w-full object-cover cursor-pointer ${isMobile ? 'aspect-[4/3]' : 'max-h-[32rem]'} active:opacity-90 transition-opacity`}
                        onClick={() => {
                          setImageModalSrc(img);
                          setImageModalOpen(true);
                        }}
                        onTouchStart={() => handleLongPressStart(img, false)}
                        onTouchEnd={handleLongPressEnd}
                        onMouseDown={() => handleLongPressStart(img, false)}
                        onMouseUp={handleLongPressEnd}
                        onMouseLeave={handleLongPressEnd}
                      />
                    </div>
                  );
                }

                return (
                  <PostImageGrid
                    images={imgs}
                    isMobile={isMobile}
                    onOpen={(i) => setGalleryIndex(i)}
                    onLongPressStart={(img) => handleLongPressStart(img, false)}
                    onLongPressEnd={handleLongPressEnd}
                  />
                );
              })()}

              {post.videoUrl && (
                autoPlayVideo ? (
                  <AutoPlayVideo
                    videoUrl={post.videoUrl}
                    posterUrl={post.imageUrl || `${post.videoUrl}#t=0.5`}
                  />
                ) : (
                  <LazyVideo
                    videoUrl={post.videoUrl}
                    posterUrl={post.imageUrl || `${post.videoUrl}#t=0.5`}
                    onLongPressStart={() => handleLongPressStart(post.videoUrl, true)}
                    onLongPressEnd={handleLongPressEnd}
                  />
                )
              )}
            </div>
          )}

          {/* Actions */}
          <div className="px-4 pt-2 pb-2" data-post-actions>
            {streakMode ? (
              <div
                className="flex h-14 items-center justify-center gap-1 text-muted-foreground"
                style={streakFooterHeight ? { height: Math.max(0, streakFooterHeight - 16) } : undefined}
                aria-label="From Wizchat"
              >
                <img src={streakLogo} alt="" className="h-3 w-3 object-contain" />
                <span className="text-[9px] font-medium">Wizchat</span>
              </div>
            ) : (
              <FbPostActions
                isLiked={isLiked}
                likeCount={likeCount}
                commentCount={comments.length}
                disabled={isOptimistic}
                onLike={handleLikePost}
                onComment={() => setShowCommentModal(true)}
                onShare={() => setShowShareBoard(true)}
              />
            )}
          </div>
        </CardContent>

        <ConfirmationDialog
          open={showDeleteConfirm}
          onOpenChange={setShowDeleteConfirm}
          title="Delete Post"
          description="Are you sure you want to delete this post? This action cannot be undone."
          onConfirm={handleDeletePost}
          confirmText="Delete"
          cancelText="Cancel"
          variant="destructive"
        />

        {/* Download & Save Dialog */}
        <AnimatePresence>
          {showDownloadConfirm && (
            <motion.div
              className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-4"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowDownloadConfirm(false)}
            >
              <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />

              <motion.div
                className="relative w-full max-w-sm rounded-2xl overflow-hidden shadow-2xl p-5 bg-popover text-popover-foreground border border-border"
                initial={{ opacity: 0, scale: 0.92, y: 40 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.92, y: 0 }}
                transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                onClick={(e) => e.stopPropagation()}
              >
                <h3 className="text-lg font-semibold text-foreground mb-4">
                  Media Options
                </h3>

                <div className="flex flex-col gap-2">
                  <motion.button
                    className="flex items-center gap-3 w-full px-4 py-3 rounded-xl text-left text-foreground font-medium text-sm transition-all hover:bg-primary/10 active:bg-primary/20 border border-transparent hover:border-primary/20"
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.05 }}
                    onClick={handleDownloadConfirm}
                  >
                    <Download className="w-5 h-5 flex-shrink-0 text-primary" />
                    <span>Download</span>
                  </motion.button>

                  <motion.button
                    className="flex items-center gap-3 w-full px-4 py-3 rounded-xl text-left text-foreground font-medium text-sm transition-all hover:bg-primary/10 active:bg-primary/20 border border-transparent hover:border-primary/20"
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.1 }}
                    onClick={async () => {
                      try {
                        const { data: { user: authUser } } = await supabase.auth.getUser();
                        if (!authUser) return;

                        const { error } = await supabase
                          .from('saved_posts')
                          .insert({
                            post_id: post.id,
                            user_id: authUser.id,
                          });

                        if (error && error.code !== '23505') throw error;

                        toast({
                          title: 'Saved',
                          description: 'Post saved to your profile',
                        });
                      } catch {
                        toast({
                          title: 'Error',
                          description: 'Failed to save post',
                          variant: 'destructive',
                        });
                      }

                      setShowDownloadConfirm(false);
                    }}
                  >
                    <Pin className="w-5 h-5 flex-shrink-0 text-primary" />
                    <span>Save Post</span>
                  </motion.button>

                  {imageCount <= 1 && (
                    <motion.button
                      className="flex items-center gap-3 w-full px-4 py-3 rounded-xl text-left text-foreground font-medium text-sm transition-all hover:bg-primary/10 active:bg-primary/20 border border-transparent hover:border-primary/20"
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.15 }}
                      onClick={() => {
                        setShowDownloadConfirm(false);
                        setShowStreak(true);
                      }}
                    >
                      <Sparkles className="w-5 h-5 flex-shrink-0 text-primary" />
                      <span>Streak</span>
                    </motion.button>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {!streakMode && showStreak && (
            <PostStreakView post={post} onClose={() => setShowStreak(false)}>
              <PostCard
                post={post}
                onPostUpdate={onPostUpdate}
                streakMode
                streakFooterHeight={document.querySelector(
                  `[data-post-id="${post.id}"] [data-post-actions]`
                )?.getBoundingClientRect().height}
              />
            </PostStreakView>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {galleryIndex !== null && (
            <PostImageGallery
              images={Array.isArray(post.imageUrls) ? post.imageUrls : []}
              startIndex={galleryIndex}
              onClose={() => setGalleryIndex(null)}
            />
          )}
        </AnimatePresence>

        <ImageModal
          src={imageModalSrc}
          alt="Post image"
          isOpen={imageModalOpen}
          onClose={() => setImageModalOpen(false)}
        />

        <ThemeAwareDialog
          open={showPinDialog}
          onOpenChange={setShowPinDialog}
          title="Pin Post"
          description="Get premium to pin this post to the top of your feed!"
          onConfirm={() => {
            setShowPinDialog(false);
            setShowPinPremium(true);
          }}
          confirmText="Get Premium"
          cancelText="Cancel"
        />

        <PremiumCodeVerification
          open={showPinPremium}
          onOpenChange={setShowPinPremium}
          featureName="Pin Post"
          onVerified={async () => {
            await dataService.pinPost(post.id);

            toast({
              title: 'Success 🎉',
              description: 'Post pinned for 24 hours!',
            });

            onPostUpdate();
          }}
        />

        <ShareBoard
          open={showShareBoard}
          onOpenChange={setShowShareBoard}
          post={post}
        />
      </Card>

      {/* Comment Modal */}
      <Dialog open={showCommentModal} onOpenChange={setShowCommentModal}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col bg-popover text-popover-foreground">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold text-foreground">
              Comments ({comments.length})
            </DialogTitle>
          </DialogHeader>

          <ScrollArea className="flex-1 pr-4 mt-4">
            {loadingComments ? (
              <div className="flex justify-center items-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
              </div>
            ) : comments.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No comments yet. Be the first to comment!
              </div>
            ) : (
              <div className="space-y-4">
                {comments.map((comment) => {
                  const renderItem = (c: any, isReply = false) => (
                    <div
                      key={c.id}
                      className={`flex gap-3 ${isReply ? 'mt-3 ml-8' : 'pb-3 border-b border-border last:border-0'}`}
                    >
                      <ClickableUserInfo
                        user={c.user}
                        showAvatar={true}
                        showName={false}
                        avatarSize={isReply ? 'w-7 h-7' : 'w-8 h-8'}
                      />

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <ClickableUserInfo
                            user={c.user}
                            showAvatar={false}
                            showName={true}
                            className="font-semibold text-sm"
                          />
                          <span className="text-xs text-muted-foreground">
                            {formatDistanceToNow(c.createdAt, { addSuffix: true })}
                          </span>
                        </div>

                        <p className="text-sm text-foreground whitespace-pre-wrap break-words">
                          {c.content}
                        </p>

                        <div className="flex items-center gap-3 mt-1.5">
                          <button
                            onClick={() => toggleCommentLike(c.id, c.isLiked)}
                            className={`flex items-center gap-1 text-xs transition-colors ${c.isLiked ? 'text-red-500' : 'text-muted-foreground hover:text-red-500'}`}
                            aria-label={c.isLiked ? 'Unlike' : 'Like'}
                          >
                            <Heart className={`w-3.5 h-3.5 ${c.isLiked ? 'fill-red-500' : ''}`} />
                            {c.likesCount > 0 && <span>{c.likesCount}</span>}
                          </button>

                          {!isReply && (
                            <button
                              onClick={() => {
                                setReplyingTo(replyingTo === c.id ? null : c.id);
                                setReplyText('');
                              }}
                              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
                            >
                              <CornerDownRight className="w-3.5 h-3.5" />
                              Reply
                            </button>
                          )}

                          {user?.id === c.userId && (
                            <button
                              onClick={() => deleteComment(c.id)}
                              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive"
                              aria-label="Delete comment"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )}
                        </div>

                        {replyingTo === c.id && !isReply && (
                          <div className="mt-2 flex gap-2">
                            <Input
                              autoFocus
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              placeholder={`Reply to ${c.user?.name || 'user'}...`}
                              className="flex-1 h-9 text-sm"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  submitReply(c.id);
                                }
                              }}
                            />
                            <Button
                              size="sm"
                              onClick={() => submitReply(c.id)}
                              disabled={!replyText.trim()}
                              className="h-9"
                            >
                              <Send className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        )}

                        {c.replies && c.replies.length > 0 && (
                          <div className="mt-2">
                            {c.replies.map((r: any) => renderItem(r, true))}
                          </div>
                        )}
                      </div>
                    </div>
                  );

                  return renderItem(comment, false);
                })}
              </div>
            )}
          </ScrollArea>

          {/* Add Comment */}
          <div className="mt-4 pt-4 border-t border-border">
            <div className="flex gap-2">
              <Textarea
                placeholder="Write a comment..."
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleAddComment();
                  }
                }}
                className="flex-1 bg-background text-foreground border-input"
                rows={2}
              />

              <Button
                onClick={handleAddComment}
                disabled={!newComment.trim() || postingComment}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {postingComment ? (
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default PostCard;
