import { useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { formatDistanceToNow } from 'date-fns';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import FbPostActions from '@/components/FbPostActions';
import { MoreVertical, ThumbsUp, ThumbsDown, MessageSquare, Share2, Edit, Trash2, X, Send, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import ClickableUserInfo from './ClickableUserInfo';
import ReadMoreText from './ReadMoreText';
import ConfirmationDialog from './ui/confirmation-dialog';
import { supabase } from '@/integrations/supabase/client';
import { ScrollArea } from '@/components/ui/scroll-area';
import ShareBoard from './ShareBoard';
import { useImageCache } from '@/hooks/useImageCache';
import { isPersistedId } from '@/lib/persistedId';

/** Offline placeholder for media that couldn't be cached */
const OfflineMediaPlaceholder = ({ type = 'image' }: { type?: 'image' | 'video' }) => (
  <div className="w-full rounded-xl bg-gradient-to-br from-muted/60 to-muted/30 border border-border/50 flex flex-col items-center justify-center gap-3 py-12 px-6">
    <div className="rounded-full bg-muted/80 p-4">
      <WifiOff className="h-7 w-7 text-muted-foreground/70" />
    </div>
    <div className="text-center space-y-1">
      <p className="text-sm font-medium text-muted-foreground">
        {type === 'video' ? 'Video unavailable offline' : 'Image unavailable offline'}
      </p>
      <p className="text-xs text-muted-foreground/60">
        Connect to the internet to view this content
      </p>
    </div>
  </div>
);

/** Cached image component for room posts */
const CachedPostImage = ({ src, onClick }: { src: string; onClick: () => void }) => {
  const { cachedUrl, isLoading, error } = useImageCache(src);
  const [loadFailed, setLoadFailed] = useState(false);

  if (loadFailed || (error && !cachedUrl)) {
    return <OfflineMediaPlaceholder type="image" />;
  }

  return (
    <div className="group cursor-pointer overflow-hidden bg-muted" onClick={onClick}>
      <img
        src={cachedUrl}
        alt="Post content"
        className="aspect-[3/2] w-full object-cover transition-opacity hover:opacity-95 sm:aspect-auto sm:max-h-[32rem]"
        onError={() => setLoadFailed(true)}
      />
    </div>
  );
};

/** Fullscreen image modal with offline cache support */
const CachedImageModal = ({ src, onClose }: { src: string; onClose: () => void }) => {
  const { cachedUrl } = useImageCache(src);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-4 backdrop-blur-xl"
      onClick={onClose}
    >
      <div className="relative max-w-7xl max-h-full">
        <img
          src={cachedUrl}
          alt="Post content"
          className="max-w-full max-h-[90vh] object-contain rounded-lg"
          onClick={(e) => e.stopPropagation()}
        />
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-2 top-2 rounded-full bg-background/80 text-foreground shadow-sm backdrop-blur-md hover:bg-background"
          onClick={onClose}
        >
          <X className="h-6 w-6" />
        </Button>
      </div>
    </div>
  );
};

interface RoomPostCardProps {
  post: any;
  onPostUpdate: () => void;
}

const RoomPostCard = ({ post, onPostUpdate }: RoomPostCardProps) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [showCommentModal, setShowCommentModal] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [isLiked, setIsLiked] = useState(false);
  const [isDisliked, setIsDisliked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [dislikeCount, setDislikeCount] = useState(0);
  const [isEditing, setIsEditing] = useState(false);
  const [editedContent, setEditedContent] = useState(post.content);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [comments, setComments] = useState<any[]>([]);
  const [commentCount, setCommentCount] = useState(0);
  const [showImageModal, setShowImageModal] = useState(false);
  const [loadingComments, setLoadingComments] = useState(false);
  const [postingComment, setPostingComment] = useState(false);
  const [showShareBoard, setShowShareBoard] = useState(false);

  // Load likes and dislikes
  useEffect(() => {
    loadLikes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id, user?.id]);

  // Subscribe to real-time reaction updates
  useEffect(() => {
    if (!isPersistedId(post.id)) return;
    const reactionsChannel = supabase
      .channel(`room_post_reactions:${post.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'room_post_reactions',
        filter: `post_id=eq.${post.id}`
      }, () => {
        // Reload reactions when they change
        loadLikes();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(reactionsChannel);
    };
  }, [post.id]);

  // Load comment count initially and subscribe to real-time updates
  useEffect(() => {
    if (!isPersistedId(post.id)) return;
    // Load initial comment count
    const loadInitialCommentCount = async () => {
      try {
        const { count, error } = await (supabase as any)
          .from('room_post_comments')
          .select('*', { count: 'exact', head: true })
          .eq('post_id', post.id);
        
        if (!error && count !== null) {
          setCommentCount(count);
        }
      } catch (error) {
        console.error('Error loading initial comment count:', error);
      }
    };
    
    loadInitialCommentCount();

    // Subscribe to new comments for real-time count updates
    const channel = supabase
      .channel(`room_post_comments:${post.id}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'room_post_comments',
        filter: `post_id=eq.${post.id}`
      }, async () => {
        if (showCommentModal) {
          loadComments();
        } else {
          // Just reload count
          const { count } = await (supabase as any)
            .from('room_post_comments')
            .select('*', { count: 'exact', head: true })
            .eq('post_id', post.id);
          if (count !== null) setCommentCount(count);
        }
      })
      .on('postgres_changes', {
        event: 'DELETE',
        schema: 'public',
        table: 'room_post_comments',
        filter: `post_id=eq.${post.id}`
      }, async () => {
        if (showCommentModal) {
          loadComments();
        } else {
          const { count } = await (supabase as any)
            .from('room_post_comments')
            .select('*', { count: 'exact', head: true })
            .eq('post_id', post.id);
          if (count !== null) setCommentCount(count);
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id]);

  // Load full comments when modal opens
  useEffect(() => {
    if (showCommentModal) {
      loadComments();
    }
  }, [showCommentModal]);

  const REACTIONS_CACHE_KEY = `room_post_reactions_${post.id}`;

  const loadLikes = async () => {
    if (!isPersistedId(post.id)) return;
    // Load from cache first for instant display
    try {
      const cached = localStorage.getItem(REACTIONS_CACHE_KEY);
      if (cached) {
        const { likes: cLikes, dislikes: cDislikes, userLiked, userDisliked } = JSON.parse(cached);
        setLikeCount(cLikes ?? 0);
        setDislikeCount(cDislikes ?? 0);
        setIsLiked(userLiked ?? false);
        setIsDisliked(userDisliked ?? false);
      }
    } catch {}

    try {
      const { data: roomReactions, error: roomError } = await (supabase as any)
        .from('room_post_reactions')
        .select('*')
        .eq('post_id', post.id);
      
      if (roomError) {
        console.error('Error loading room reactions:', roomError);
        return; // Keep cached values
      }

      const reactions = roomReactions || [];
      const likes = reactions.filter((r: any) => r.emoji === '👍');
      const dislikes = reactions.filter((r: any) => r.emoji === '👎');
      const userLiked = user ? !!likes.find((r: any) => r.user_id === user.id) : false;
      const userDisliked = user ? !!dislikes.find((r: any) => r.user_id === user.id) : false;

      setLikeCount(likes.length);
      setDislikeCount(dislikes.length);
      setIsLiked(userLiked);
      setIsDisliked(userDisliked);

      // Cache for offline / instant re-display
      try {
        localStorage.setItem(REACTIONS_CACHE_KEY, JSON.stringify({
          likes: likes.length,
          dislikes: dislikes.length,
          userLiked,
          userDisliked,
        }));
      } catch {}
    } catch (error) {
      console.error('Error loading likes:', error);
      // Cached values remain displayed
    }
  };

  const loadComments = async () => {
    setLoadingComments(true);
    try {
      // Fetch comments
      const { data: commentsData, error } = await (supabase as any)
        .from('room_post_comments')
        .select('*')
        .eq('post_id', post.id)
        .order('created_at', { ascending: true });
      
      if (error) {
        console.error('Error loading comments:', error);
        setComments([]);
        setCommentCount(0);
        return;
      }
      
      if (commentsData) {
        // Fetch profiles for each comment
        const commentsWithUsers = await Promise.all(
          commentsData.map(async (comment: any) => {
            try {
              const { data: profile } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', comment.user_id)
                .single();
              return {
                id: comment.id,
                content: comment.content,
                createdAt: new Date(comment.created_at),
                user: profile || null
              };
            } catch (err) {
              return {
                id: comment.id,
                content: comment.content,
                createdAt: new Date(comment.created_at),
                user: null
              };
            }
          })
        );
        setComments(commentsWithUsers);
        setCommentCount(commentsWithUsers.length);
      } else {
        setComments([]);
        setCommentCount(0);
      }
    } catch (error) {
      console.error('Error loading comments:', error);
      setComments([]);
      setCommentCount(0);
    } finally {
      setLoadingComments(false);
    }
  };

  const handleLikePost = async () => {
    if (!user) return;

    const wasLiked = isLiked;
    const wasDisliked = isDisliked;
    
    // Optimistic update
    if (isLiked) {
      setIsLiked(false);
      setLikeCount(prev => Math.max(0, prev - 1));
    } else {
      if (isDisliked) {
        setIsDisliked(false);
        setDislikeCount(prev => Math.max(0, prev - 1));
      }
      setIsLiked(true);
      setLikeCount(prev => prev + 1);
    }

    try {
      // Use room_post_reactions for room posts
      if (wasLiked) {
        const { error } = await (supabase as any)
          .from('room_post_reactions')
          .delete()
          .eq('post_id', post.id)
          .eq('user_id', user.id)
          .eq('emoji', '👍');
        
        if (error) {
          console.error('Delete like error:', error);
          throw error;
        }
      } else {
        // Delete dislike if exists
        if (wasDisliked) {
          const { error } = await (supabase as any)
            .from('room_post_reactions')
            .delete()
            .eq('post_id', post.id)
            .eq('user_id', user.id)
            .eq('emoji', '👎');
          
          if (error) {
            console.error('Delete dislike error:', error);
            throw error;
          }
        }
        
        // Check if reaction already exists (handle unique constraint)
        const { data: existing } = await (supabase as any)
          .from('room_post_reactions')
          .select('id')
          .eq('post_id', post.id)
          .eq('user_id', user.id)
          .eq('emoji', '👍')
          .maybeSingle();
        
        if (!existing) {
          const { error: insertError } = await (supabase as any)
            .from('room_post_reactions')
            .insert({
              post_id: post.id,
              user_id: user.id,
              emoji: '👍'
            });
          
          if (insertError) {
            // If it's a unique constraint error, it's okay - reaction already exists
            if (insertError.code !== '23505') {
              console.error('Insert like error:', insertError);
              throw insertError;
            }
          }
        }
      }
      
      // Show success message
      toast({
        title: "Success! 👍",
        description: wasLiked ? "Like removed" : "Post liked successfully"
      });
      
      // Sync with server after a brief delay (real-time subscription will also update)
      setTimeout(() => {
        loadLikes();
      }, 300);
    } catch (error: any) {
      console.error('Error liking post:', error);
      // Revert optimistic update on error
      setIsLiked(wasLiked);
      setIsDisliked(wasDisliked);
      setLikeCount(prev => wasLiked ? prev + 1 : prev - 1);
      setDislikeCount(prev => wasDisliked ? prev + 1 : prev - 1);
      loadLikes();
      toast({
        title: "Like queued",
        description: "Your like count will be updated once you are connected"
      });
    }
  };

  const handleDislikePost = async () => {
    if (!user) return;

    const wasLiked = isLiked;
    const wasDisliked = isDisliked;
    
    // Optimistic update
    if (isDisliked) {
      setIsDisliked(false);
      setDislikeCount(prev => Math.max(0, prev - 1));
    } else {
      if (isLiked) {
        setIsLiked(false);
        setLikeCount(prev => Math.max(0, prev - 1));
      }
      setIsDisliked(true);
      setDislikeCount(prev => prev + 1);
    }

    try {
      // Use room_post_reactions for room posts
      if (wasDisliked) {
        const { error } = await (supabase as any)
          .from('room_post_reactions')
          .delete()
          .eq('post_id', post.id)
          .eq('user_id', user.id)
          .eq('emoji', '👎');
        
        if (error) {
          console.error('Delete dislike error:', error);
          throw error;
        }
      } else {
        // Delete like if exists
        if (wasLiked) {
          const { error } = await (supabase as any)
            .from('room_post_reactions')
            .delete()
            .eq('post_id', post.id)
            .eq('user_id', user.id)
            .eq('emoji', '👍');
          
          if (error) {
            console.error('Delete like error:', error);
            throw error;
          }
        }
        
        // Check if reaction already exists (handle unique constraint)
        const { data: existing } = await (supabase as any)
          .from('room_post_reactions')
          .select('id')
          .eq('post_id', post.id)
          .eq('user_id', user.id)
          .eq('emoji', '👎')
          .maybeSingle();
        
        if (!existing) {
          const { error: insertError } = await (supabase as any)
            .from('room_post_reactions')
            .insert({
              post_id: post.id,
              user_id: user.id,
              emoji: '👎'
            });
          
          if (insertError) {
            // If it's a unique constraint error, it's okay - reaction already exists
            if (insertError.code !== '23505') {
              console.error('Insert dislike error:', insertError);
              throw insertError;
            }
          }
        }
      }
      
      // Show success message
      toast({
        title: "Success! 👎",
        description: wasDisliked ? "Dislike removed" : "Post disliked successfully"
      });
      
      // Sync with server after a brief delay (real-time subscription will also update)
      setTimeout(() => {
        loadLikes();
      }, 300);
    } catch (error: any) {
      console.error('Error disliking post:', error);
      // Revert optimistic update on error
      setIsLiked(wasLiked);
      setIsDisliked(wasDisliked);
      setLikeCount(prev => wasLiked ? prev + 1 : prev - 1);
      setDislikeCount(prev => wasDisliked ? prev + 1 : prev - 1);
      loadLikes();
      toast({
        title: "Error",
        description: error.message || "Failed to dislike post",
        variant: "destructive"
      });
    }
  };

  const handleAddComment = async () => {
    if (!newComment.trim() || !user) return;

    const commentContent = newComment.trim();
    setPostingComment(true);
    
    // Optimistic update - add comment immediately
    const tempComment = {
      id: `temp-${Date.now()}`,
      content: commentContent,
      createdAt: new Date(),
      user: {
        id: user.id,
        name: user.name || '',
        username: user.username || '',
        email: user.email || '',
        avatar: user.avatar || user.photoURL || '',
      }
    };
    
    setComments(prev => [...prev, tempComment]);
    setCommentCount(prev => prev + 1);
    setNewComment('');

    try {
      const { data, error } = await (supabase as any)
        .from('room_post_comments')
        .insert([{
          post_id: post.id,
          user_id: user.id,
          content: commentContent
        }])
        .select()
        .single();

      if (error) {
        console.error('Insert comment error:', error);
        throw error;
      }

      // Replace temp comment with real one
      if (data) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .single();
        
        setComments(prev => prev.map(c => 
          c.id === tempComment.id 
            ? {
                id: data.id,
                content: (data as any).content,
                createdAt: new Date((data as any).created_at),
                user: profile || tempComment.user
              }
            : c
        ));
        // Comment count already updated optimistically
      }
      
      toast({
        title: "Success! 💬",
        description: "Comment posted successfully"
      });
    } catch (error: any) {
      console.error('Error creating comment:', error);
      // Remove optimistic comment on error
      setComments(prev => prev.filter(c => c.id !== tempComment.id));
      setCommentCount(prev => Math.max(0, prev - 1));
      setNewComment(commentContent); // Restore comment text
      toast({
        title: "Error",
        description: error.message || error.details || "Failed to post comment",
        variant: "destructive"
      });
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeletePost = async () => {
    try {
      await supabase.from('room_posts').delete().eq('id', post.id);
      onPostUpdate();
      toast({
        title: "Success",
        description: "Post deleted successfully"
      });
    } catch (error) {
      console.error('Error deleting post:', error);
      toast({
        title: "Error",
        description: "Failed to delete post",
        variant: "destructive"
      });
    }
  };

  const handleUpdatePost = async () => {
    try {
      await supabase
        .from('room_posts')
        .update({ content: editedContent })
        .eq('id', post.id);
      setIsEditing(false);
      onPostUpdate();
      toast({
        title: "Success",
        description: "Post updated successfully"
      });
    } catch (error) {
      console.error('Error updating post:', error);
      toast({
        title: "Error",
        description: "Failed to update post",
        variant: "destructive"
      });
    }
  };

  return (
    <>
      <Card className="social-surface w-full overflow-hidden rounded-lg text-card-foreground">
        <CardContent className="p-0">
          {/* Home-style post header */}
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 sm:px-4 sm:pb-3 sm:pt-4">
            <div className="min-w-0 flex-1">
              <ClickableUserInfo
                user={post.user}
                showAvatar={true}
                showName={true}
                avatarSize="w-8 h-8 sm:w-9 sm:h-9"
              />
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <span className="whitespace-nowrap text-[9px] sm:text-[11px] text-muted-foreground">
                {formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}
              </span>

              {user?.id === post.user_id && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <span className="sr-only">Open post actions</span>
                      <MoreVertical className="h-[18px] w-[18px]" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="rounded-2xl border-border/60 bg-popover p-1.5 text-popover-foreground">
                    <DropdownMenuLabel className="px-3 text-xs text-muted-foreground">Post actions</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => setIsEditing(true)} className="rounded-xl">
                      <Edit className="mr-2 h-4 w-4" /> Edit post
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setShowDeleteConfirm(true)} className="rounded-xl">
                      <Trash2 className="mr-2 h-4 w-4" /> Delete post
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>

          {/* Content */}
          {isEditing ? (
            <div className="px-4 pb-4">
              <Textarea
                value={editedContent}
                onChange={(e) => setEditedContent(e.target.value)}
                className="min-h-[110px] resize-none rounded-2xl border-border/60 bg-muted/40 text-foreground focus-visible:ring-primary/25"
              />
              <div className="mt-3 flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setIsEditing(false)} className="rounded-full">
                  Cancel
                </Button>
                <Button size="sm" onClick={handleUpdatePost} className="rounded-full px-5">
                  Save changes
                </Button>
              </div>
            </div>
          ) : (
            <div>
              {post.content && (
                <div className="px-3 pb-2 sm:px-4 sm:pb-3">
                  <ReadMoreText
                    text={post.content}
                    maxLength={220}
                    className="text-[12px] leading-relaxed text-foreground sm:text-sm"
                  />
                </div>
              )}

              {post.image_url && (
                <CachedPostImage
                  src={post.image_url}
                  onClick={() => setShowImageModal(true)}
                />
              )}

              {post.video_url && (
                <div className="relative overflow-hidden bg-muted">
                  <video
                    src={post.video_url}
                    controls
                    className="max-h-[18rem] w-full cursor-pointer sm:max-h-[32rem]"
                    preload="metadata"
                    onError={(e) => {
                      const target = e.currentTarget;
                      const parent = target.parentElement;
                      if (parent) {
                        target.style.display = 'none';
                        const placeholder = document.createElement('div');
                        placeholder.id = `offline-video-${post.id}`;
                        parent.appendChild(placeholder);
                      }
                    }}
                  >
                    Your browser does not support the video tag.
                  </video>
                </div>
              )}
            </div>
          )}

          {/* Familiar post actions */}
          <div className="px-2 pb-1 sm:px-3 sm:pb-3">
            <FbPostActions
              isLiked={isLiked}
              likeCount={likeCount}
              commentCount={commentCount}
              isDisliked={isDisliked}
              dislikeCount={dislikeCount}
              onLike={handleLikePost}
              onDislike={handleDislikePost}
              onComment={() => setShowCommentModal(true)}
              onShare={() => setShowShareBoard(true)}
            />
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
      </Card>

      {/* Comment Modal */}
      <Dialog open={showCommentModal} onOpenChange={setShowCommentModal}>
        <DialogContent className="flex max-h-[86dvh] w-[calc(100%_-_1rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-lg border-border/60 bg-popover p-0 text-popover-foreground shadow-2xl">
          <DialogHeader className="border-b border-border/50 px-3 py-2.5 text-left sm:px-5 sm:py-4">
            <DialogTitle className="text-sm font-semibold sm:text-lg text-foreground">
              Comments
              <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{commentCount}</span>
            </DialogTitle>
          </DialogHeader>

          <ScrollArea className="min-h-0 flex-1 px-3 py-3 sm:px-4 sm:py-4">
            {loadingComments ? (
              <div className="flex justify-center items-center py-8">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary"></div>
              </div>
            ) : comments.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-12 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <MessageSquare className="h-5 w-5" />
                </div>
                <p className="text-sm font-bold text-foreground">No comments yet</p>
                <p className="mt-1 text-xs text-muted-foreground">Be the first to join this conversation.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {comments.map((comment) => (
                  <div key={comment.id} className="social-enter flex gap-3">
                    <ClickableUserInfo 
                      user={comment.user}
                      showAvatar={true}
                      showName={false}
                      avatarSize="w-8 h-8"
                    />
                    <div className="min-w-0 flex-1 rounded-lg rounded-tl-sm bg-muted/60 px-3 py-2 sm:py-3">
                      <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <ClickableUserInfo
                          user={comment.user}
                          showAvatar={false}
                          showName={true}
                          className="text-sm font-bold text-foreground"
                        />
                        <span className="text-[11px] text-muted-foreground">
                          {formatDistanceToNow(comment.createdAt, { addSuffix: true })}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                        {comment.content}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>

          {/* Add Comment */}
          <div className="border-t border-border/50 bg-card/70 p-3 sm:p-4">
            <div className="flex items-end gap-2">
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
                className="max-h-28 min-h-[44px] flex-1 resize-none rounded-2xl border-border/60 bg-muted/50 px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/25"
                rows={2}
              />
              <Button 
                onClick={handleAddComment} 
                disabled={!newComment.trim() || postingComment}
                className="h-11 w-11 shrink-0 rounded-full bg-primary text-primary-foreground shadow-sm"
              >
                {postingComment ? (
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground"></div>
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Image Modal - uses CachedModalImage for offline support */}
      {showImageModal && post.image_url && (
        <CachedImageModal
          src={post.image_url}
          onClose={() => setShowImageModal(false)}
        />
      )}
      
      <ShareBoard
        open={showShareBoard}
        onOpenChange={setShowShareBoard}
        post={{
          id: post.id,
          content: post.content,
          imageUrl: post.image_url,
          videoUrl: post.video_url,
          user: post.user ? {
            name: post.user.name || '',
            username: post.user.username || ''
          } : undefined
        }}
      />
    </>
  );
};

export default RoomPostCard;
