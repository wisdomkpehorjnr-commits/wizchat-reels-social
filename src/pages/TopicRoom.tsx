
import React, { useEffect, useState } from "react";
import Layout from "@/components/Layout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft,
  Camera,
  Video,
  X,
  RefreshCw,
  ArrowUp,
  Send,
  ImagePlus,
  MessageCircle,
  Users,
  Sparkles,
  Plus,
  Film,
} from "lucide-react";
import RoomPostCard from "@/components/RoomPostCard";
import SmartAvatar from "@/components/SmartAvatar";
import { MediaService } from "@/services/mediaService";

interface PostType {
  id: string;
  content: string;
  image_url?: string;
  video_url?: string;
  media_url?: string;
  media_type?: string;
  user_id: string;
  created_at: string;
  updated_at?: string;
  user?: any;
}

const TopicRoom = () => {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [posts, setPosts] = useState<PostType[]>([]);
  const [content, setContent] = useState("");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<"image" | "video" | null>(null);
  const [uploading, setUploading] = useState(false);
  const [roomName, setRoomName] = useState("");
  const [roomDescription, setRoomDescription] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [composerExpanded, setComposerExpanded] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 500);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (roomId && user?.id) {
      const ensureParticipant = async () => {
        try {
          const { error } = await supabase
            .from("room_participants")
            .upsert(
              {
                room_id: roomId,
                user_id: user.id,
                joined_at: new Date().toISOString(),
              },
              {
                onConflict: "room_id,user_id",
                ignoreDuplicates: true,
              }
            );

          if (error) throw error;
          await Promise.all([loadRoom(), loadPosts()]);
        } catch (err) {
          console.warn("Error ensuring participant status:", err);
        }
      };

      ensureParticipant();

      const channel = supabase
        .channel(`room_posts:${roomId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "room_posts",
            filter: `room_id=eq.${roomId}`,
          },
          async (payload) => {
            const newPost = payload.new as PostType;

            const { data: profile } = await supabase
              .from("profiles")
              .select("*")
              .eq("id", newPost.user_id)
              .single();

            setPosts((prev) => {
              const exists = prev.some((p) => p.id === newPost.id);
              if (exists) return prev;

              const filtered = prev.filter(
                (p) =>
                  p.id !== newPost.id &&
                  (!p.id.startsWith("temp-") || p.content !== newPost.content)
              );

              return [{ ...newPost, user: profile || null }, ...filtered];
            });
          }
        )
        .on(
          "postgres_changes",
          {
            event: "DELETE",
            schema: "public",
            table: "room_posts",
            filter: `room_id=eq.${roomId}`,
          },
          (payload) => {
            setPosts((prev) =>
              prev.filter((p) => p.id !== (payload.old as PostType).id)
            );
          }
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "room_posts",
            filter: `room_id=eq.${roomId}`,
          },
          async (payload) => {
            const updatedPost = payload.new as PostType;
            setPosts((prev) =>
              prev.map((p) =>
                p.id === updatedPost.id
                  ? { ...updatedPost, user: p.user }
                  : p
              )
            );
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    } else if (roomId) {
      loadRoom();
      loadPosts();
    }
  }, [roomId, user?.id]);

  const loadRoom = async () => {
    const { data } = await supabase
      .from("topic_rooms")
      .select("name, description")
      .eq("id", roomId)
      .maybeSingle();

    if (data) {
      setRoomName(data.name);
      setRoomDescription(data.description || "");
    }
  };

  const CACHE_KEY = `topic_room_posts_${roomId}`;

  const loadPosts = async (announce = false) => {
    setRefreshing(true);
    setLoadingPosts(true);

    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        const cachedPosts = JSON.parse(cached);
        if (Array.isArray(cachedPosts) && cachedPosts.length > 0) {
          setPosts(cachedPosts);
          setLoadingPosts(false);
        }
      }
    } catch {}

    try {
      const { data, error } = await supabase
        .from("room_posts")
        .select(`
          *,
          profiles!room_posts_user_id_fkey (
            id,
            name,
            username,
            email,
            avatar,
            photoURL:avatar
          )
        `)
        .eq("room_id", roomId)
        .order("created_at", { ascending: false });

      if (error) {
        const { data: fallbackData, error: fallbackError } = await supabase
          .from("room_posts")
          .select("*")
          .eq("room_id", roomId)
          .order("created_at", { ascending: false });

        if (fallbackError) {
          toast({
            title: "Refresh failed",
            description: fallbackError.message,
            variant: "destructive",
          });
          return;
        }

        const postsWithUsers = await Promise.all(
          (fallbackData || []).map(async (post: any) => {
            const { data: profile } = await supabase
              .from("profiles")
              .select("*")
              .eq("id", post.user_id)
              .single();

            return { ...post, user: profile || null };
          })
        );

        const filtered = postsWithUsers.filter(
          (p: any) => !(typeof p.id === "string" && p.id.startsWith("temp-"))
        );

        setPosts(filtered);
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(filtered));
        } catch {}
      } else {
        const mappedPosts = (data || []).map((post: any) => ({
          ...post,
          user: post.profiles || null,
        }));

        const filtered = mappedPosts.filter(
          (p: any) => !(typeof p.id === "string" && p.id.startsWith("temp-"))
        );

        setPosts(filtered);
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(filtered));
        } catch {}
      }

      if (announce && !error) {
        toast({
          title: "You're up to date",
          description: "The latest room posts are here",
        });
      }
    } catch (err: any) {
      console.error("Error loading posts:", err);

      if (posts.length === 0) {
        toast({
          title: "Offline",
          description: "No cached posts available",
          variant: "destructive",
        });
      }
    } finally {
      setRefreshing(false);
      setLoadingPosts(false);
    }
  };

  const handleFileSelect = (file: File, type: "image" | "video") => {
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaFile(file);
    setMediaType(type);
    setMediaPreview(URL.createObjectURL(file));
  };

  const clearMedia = () => {
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaFile(null);
    setMediaPreview(null);
    setMediaType(null);
  };

  const openFilePicker = (type: "image" | "video") => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = type === "image" ? "image/*" : "video/*";

    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) handleFileSelect(file, type);
    };

    input.click();
  };

  const handlePost = async () => {
    if (!content.trim() && !mediaFile) return;

    setUploading(true);

    try {
      let mediaUrl = null;

      if (mediaFile) {
        mediaUrl =
          mediaType === "video"
            ? await MediaService.uploadPostVideo(mediaFile)
            : await MediaService.uploadPostImage(mediaFile);
      }

      const tempPost: PostType = {
        id: `temp-${Date.now()}`,
        content,
        user_id: user?.id || "",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        [mediaType === "image" ? "image_url" : "video_url"]:
          mediaUrl || undefined,
        media_type: mediaType || "text",
        user: user
          ? {
              id: user.id,
              name: user.name || "",
              email: user.email || "",
              username: user.username || "",
              avatar: user.photoURL || "",
            }
          : undefined,
      };

      setPosts((prev) => [tempPost, ...prev]);

      setTimeout(() => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }, 10);

      if (user?.id && roomId) {
        const { error: participantError } = await supabase
          .from("room_participants")
          .upsert(
            {
              room_id: roomId,
              user_id: user.id,
              joined_at: new Date().toISOString(),
            },
            {
              onConflict: "room_id,user_id",
              ignoreDuplicates: true,
            }
          );

        if (participantError) throw participantError;
      }

      const insertData: any = {
        room_id: roomId,
        user_id: user?.id,
        content: content.trim() || "",
        media_type: mediaType || "text",
      };

      if (mediaUrl) {
        if (mediaType === "image") {
          insertData.image_url = mediaUrl;
        } else if (mediaType === "video") {
          insertData.video_url = mediaUrl;
        }

        insertData.media_type = mediaType;
      }

      const { data, error } = await supabase
        .from("room_posts")
        .insert([insertData])
        .select()
        .single();

      if (error) {
        console.error("Error creating post:", error);
        throw error;
      }

      if (data && user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", user.id)
          .single();

        if (profile) {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === tempPost.id ? { ...data, user: profile } : p
            )
          );
        } else {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === tempPost.id
                ? { ...data, user: tempPost.user }
                : p
            )
          );
        }
      }

      setContent("");
      clearMedia();
      setComposerExpanded(false);

      setTimeout(() => {
        toast({
          title: "Post shared",
          description: "Your post is now live in this room",
        });
      }, 500);
    } catch (error) {
      console.error("Error:", error);
      setPosts((prev) => prev.filter((p) => !p.id.startsWith("temp-")));

      toast({
        title: "Error",
        description: "Failed to create post",
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <Layout>
      <div className="social-page relative overflow-x-hidden">
        <main className="mx-auto w-full max-w-2xl px-3 pb-28 pt-3 sm:px-5 sm:pt-4">
          <div className="mx-auto w-full space-y-4 sm:space-y-5">
            {/* Compact native room bar */}
            <header className="social-appbar sticky top-16 z-30 -mx-3 rounded-b-[24px] px-3 py-2.5 sm:-mx-5 sm:px-5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate("/topics")}
                  aria-label="Back to topic rooms"
                  className="social-icon-button border-0 bg-transparent"
                >
                  <ArrowLeft className="h-5 w-5" strokeWidth={2.4} />
                </button>

                <div className="min-w-0 flex-1 text-center">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-primary">
                    Community room
                  </p>
                  <h1 className="truncate text-[18px] font-extrabold tracking-tight text-foreground sm:text-xl">
                    {roomName || "Topic Room"}
                  </h1>
                </div>

                <button
                  type="button"
                  onClick={() => loadPosts(true)}
                  disabled={refreshing}
                  aria-label="Refresh room"
                  className="social-icon-button border-0 bg-transparent"
                >
                  <RefreshCw
                    className={`h-[18px] w-[18px] ${refreshing ? "animate-spin" : ""}`}
                  />
                </button>
              </div>
            </header>

            {/* Room identity */}
            <section className="social-hero social-enter relative overflow-hidden rounded-[26px] p-4 sm:p-5">
              <div className="pointer-events-none absolute -right-12 -top-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
              <div className="relative flex items-center gap-3.5">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[20px] bg-primary text-primary-foreground shadow-sm">
                  <MessageCircle className="h-6 w-6" strokeWidth={2.3} />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[17px] font-extrabold tracking-tight text-foreground">
                    {roomName || "Topic Room"}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-muted-foreground">
                    {roomDescription || "Share ideas, photos and videos with this community."}
                  </p>
                </div>
                <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-background/60 px-3 py-1.5 text-[11px] font-bold text-muted-foreground sm:flex">
                  <Users className="h-3.5 w-3.5" />
                  {posts.length} {posts.length === 1 ? "post" : "posts"}
                </span>
              </div>
            </section>

            {/* Home-style post composer */}
            <section id="room-composer" className="social-surface social-enter overflow-hidden rounded-2xl">
              {!composerExpanded && !content && !mediaPreview ? (
                <button
                  type="button"
                  onClick={() => setComposerExpanded(true)}
                  aria-label="Create a post in this room"
                  aria-expanded={false}
                  className="group flex min-h-[66px] w-full items-center gap-3 p-3 text-left"
                >
                  <SmartAvatar
                    src={user?.photoURL || user?.avatar}
                    alt={user?.name}
                    className="h-10 w-10"
                  />
                  <span className="flex h-11 min-w-0 flex-1 items-center rounded-full bg-muted/60 px-4 text-sm text-muted-foreground transition-colors group-hover:bg-muted">
                    Share something with this room…
                  </span>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Plus className="h-5 w-5" strokeWidth={2.5} />
                  </span>
                </button>
              ) : (
                <div className="p-3 sm:p-4">
                  <div className="flex items-start gap-3">
                    <SmartAvatar
                      src={user?.photoURL || user?.avatar}
                      alt={user?.name}
                      className="h-10 w-10"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="px-1 pt-1 text-sm font-bold text-foreground">
                        {user?.name || "Your post"}
                      </p>
                      <Textarea
                        autoFocus
                        placeholder="What's on your mind?"
                        value={content}
                        onChange={(e) => setContent(e.target.value)}
                        className="mt-1 min-h-[104px] resize-none border-0 bg-transparent px-1 py-2 text-[15px] leading-relaxed text-foreground shadow-none placeholder:text-muted-foreground focus-visible:ring-0"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!uploading) {
                          setComposerExpanded(false);
                          clearMedia();
                        }
                      }}
                      aria-label="Close composer"
                      className="social-icon-button h-8 w-8 border-0 bg-transparent"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {mediaPreview && (
                    <div className="relative mt-3 overflow-hidden rounded-2xl border border-border/60 bg-muted/30">
                      {mediaType === "image" ? (
                        <img
                          src={mediaPreview}
                          alt="Selected preview"
                          className="max-h-[420px] w-full object-contain"
                        />
                      ) : (
                        <video src={mediaPreview} controls className="max-h-[420px] w-full" />
                      )}
                      <button
                        type="button"
                        onClick={clearMedia}
                        aria-label="Remove selected media"
                        className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-background/85 text-foreground shadow-sm backdrop-blur-md"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-3">
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => openFilePicker("image")}
                        className="h-10 rounded-full px-3 font-bold text-muted-foreground hover:bg-primary/10 hover:text-primary"
                      >
                        <ImagePlus className="mr-1.5 h-[18px] w-[18px]" />
                        <span className="text-xs">Photo</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => openFilePicker("video")}
                        className="h-10 rounded-full px-3 font-bold text-muted-foreground hover:bg-primary/10 hover:text-primary"
                      >
                        <Film className="mr-1.5 h-[18px] w-[18px]" />
                        <span className="text-xs">Video</span>
                      </Button>
                    </div>
                    <Button
                      type="button"
                      onClick={handlePost}
                      disabled={(!content.trim() && !mediaFile) || uploading}
                      className="h-10 min-w-[92px] rounded-full px-5 font-extrabold shadow-sm active:scale-[0.97]"
                    >
                      {uploading ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <Send className="mr-2 h-4 w-4" />
                          Post
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              )}
            </section>

            {/* Feed heading */}
            <div className="flex items-end justify-between gap-3 px-1 pt-2">
              <div>
                <h2 className="text-[17px] font-extrabold tracking-tight text-foreground">
                  Latest posts
                </h2>
                <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                  Join the conversation
                </p>
              </div>
              <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-extrabold tabular-nums text-muted-foreground">
                {posts.length}
              </span>
            </div>

            {/* Posts feed */}
            <section className="space-y-4">
              {loadingPosts ? (
                <div className="social-surface rounded-2xl p-4">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 animate-pulse rounded-full bg-muted" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-1/3 animate-pulse rounded-full bg-muted" />
                      <div className="h-3 w-2/3 animate-pulse rounded-full bg-muted/70" />
                    </div>
                  </div>
                  <div className="mt-5 h-40 animate-pulse rounded-2xl bg-muted/60" />
                </div>
              ) : posts.length === 0 ? (
                <div className="social-surface social-enter flex flex-col items-center rounded-[26px] px-6 py-12 text-center">
                  <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <MessageCircle className="h-7 w-7" strokeWidth={2} />
                  </div>
                  <h3 className="text-[17px] font-extrabold tracking-tight text-foreground">
                    Start the conversation
                  </h3>
                  <p className="mt-2 max-w-xs text-[13px] leading-relaxed text-muted-foreground">
                    Share the first thought, photo or video with this community.
                  </p>
                  <Button
                    type="button"
                    onClick={() => {
                      setComposerExpanded(true);
                      document.getElementById("room-composer")?.scrollIntoView({ behavior: "smooth", block: "center" });
                    }}
                    className="mt-5 h-10 rounded-full px-5 text-[13px] font-bold"
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Create a post
                  </Button>
                </div>
              ) : (
                posts.map((post) => (
                  <RoomPostCard
                    key={post.id}
                    post={{
                      id: post.id,
                      user_id: post.user_id,
                      content: post.content,
                      image_url: post.image_url || post.media_url,
                      video_url: post.video_url,
                      media_type: post.media_type || "text",
                      created_at: post.created_at,
                      updated_at: post.updated_at || post.created_at,
                      user: post.user,
                    }}
                    onPostUpdate={() => loadPosts(false)}
                  />
                ))
              )}
            </section>
          </div>
        </main>

        {/* Scroll to top */}
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Scroll to top"
          className={`fixed bottom-24 right-4 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-all duration-300 hover:scale-105 active:scale-95 sm:right-6 ${
            showScrollTop
              ? "translate-y-0 opacity-100"
              : "pointer-events-none translate-y-4 opacity-0"
          }`}
        >
          <ArrowUp className="h-5 w-5" />
        </button>
      </div>
    </Layout>
  );
};

export default TopicRoom;
