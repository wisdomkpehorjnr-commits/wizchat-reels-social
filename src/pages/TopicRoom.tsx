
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
  const [showFlash, setShowFlash] = useState(false);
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
      .select("name")
      .eq("id", roomId)
      .maybeSingle();

    if (data) setRoomName(data.name);
  };

  const CACHE_KEY = `topic_room_posts_${roomId}`;

  const loadPosts = async () => {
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

      if (!error) {
        toast({
          title: "Refreshed",
          description: "Room feed is up to date",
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

      setTimeout(() => {
        setShowFlash(true);
        setTimeout(() => setShowFlash(false), 200);
      }, 50);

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
          title: "Success! 🎉",
          description: "Post created successfully",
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
      <div className="relative min-h-full w-full overflow-x-hidden">
        {showFlash && (
          <div className="pointer-events-none fixed inset-0 z-[60] bg-primary/10 animate-in fade-in-0 duration-200" />
        )}

        <main className="mx-auto w-full max-w-none px-3 pb-28 pt-3 sm:px-5 sm:pt-5 lg:px-8">
          <div className="mx-auto w-full max-w-6xl space-y-5 sm:space-y-6">
            {/* Room top bar */}
            <header className="relative overflow-hidden rounded-[1.7rem] border border-border/60 bg-card/85 p-4 shadow-sm backdrop-blur-xl sm:rounded-[2rem] sm:p-6 lg:p-7">
              <div className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-primary/10 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-24 left-1/3 h-44 w-44 rounded-full bg-primary/5 blur-3xl" />

              <div className="relative flex items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => navigate("/topics")}
                  aria-label="Back to topic rooms"
                  className="h-11 w-11 shrink-0 rounded-2xl bg-muted/70 text-foreground hover:bg-muted"
                >
                  <ArrowLeft className="h-5 w-5" />
                </Button>

                <div className="flex min-w-0 flex-1 items-center justify-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary sm:h-12 sm:w-12">
                    <MessageCircle className="h-5 w-5 sm:h-6 sm:w-6" />
                  </div>

                  <div className="min-w-0 text-center">
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary sm:text-xs">
                      WizChat community
                    </p>
                    <h1 className="truncate text-lg font-extrabold tracking-tight text-foreground sm:text-2xl">
                      {roomName || "Topic Room"}
                    </h1>
                    <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                      A place to share and connect
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={loadPosts}
                  disabled={refreshing}
                  aria-label="Refresh room"
                  className="h-11 w-11 shrink-0 rounded-2xl bg-muted/70 text-foreground hover:bg-muted"
                >
                  <RefreshCw
                    className={`h-5 w-5 ${refreshing ? "animate-spin" : ""}`}
                  />
                </Button>
              </div>

              <div className="relative mt-5 flex items-center justify-center gap-2 rounded-2xl bg-primary/[0.07] px-4 py-3 text-center">
                <Sparkles className="h-4 w-4 shrink-0 text-primary" />
                <p className="text-xs font-semibold text-muted-foreground sm:text-sm">
                  Share your thoughts and join the conversation
                </p>
              </div>
            </header>

            {/* Create post composer */}
            <section className="overflow-hidden rounded-[1.7rem] border border-border/60 bg-card shadow-sm sm:rounded-[2rem]">
              <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-4 sm:px-6 sm:pt-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Plus className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-foreground sm:text-lg">
                      Create a post
                    </h2>
                    <p className="text-xs font-medium text-muted-foreground">
                      Start a conversation in this room
                    </p>
                  </div>
                </div>

                {!composerExpanded && !mediaPreview && (
                  <span className="rounded-full bg-primary/10 px-3 py-1.5 text-[10px] font-bold text-primary sm:text-xs">
                    COMMUNITY
                  </span>
                )}
              </div>

              <div className="px-4 pb-4 sm:px-6 sm:pb-6">
                <div
                  className={`rounded-2xl border border-border/70 bg-muted/35 transition-all duration-200 ${
                    composerExpanded || content || mediaPreview
                      ? "rounded-[1.5rem]"
                      : "rounded-full"
                  }`}
                >
                  <Textarea
                    placeholder="What's on your mind?"
                    value={content}
                    onFocus={() => setComposerExpanded(true)}
                    onChange={(e) => setContent(e.target.value)}
                    className={`resize-none border-0 bg-transparent px-4 text-sm font-medium leading-relaxed text-foreground shadow-none placeholder:text-muted-foreground focus-visible:ring-0 sm:px-5 ${
                      composerExpanded || content || mediaPreview
                        ? "min-h-[120px] py-4"
                        : "min-h-[52px] py-4"
                    }`}
                  />
                </div>

                {mediaPreview && (
                  <div className="relative mt-4 overflow-hidden rounded-2xl border border-border/70 bg-muted/30">
                    {mediaType === "image" ? (
                      <img
                        src={mediaPreview}
                        alt="Selected image preview"
                        className="max-h-[420px] w-full object-contain"
                      />
                    ) : (
                      <video
                        src={mediaPreview}
                        controls
                        className="max-h-[420px] w-full"
                      />
                    )}

                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      onClick={clearMedia}
                      aria-label="Remove selected media"
                      className="absolute right-3 top-3 h-10 w-10 rounded-full bg-background/90 text-foreground shadow-lg backdrop-blur-md hover:bg-background"
                    >
                      <X className="h-5 w-5" />
                    </Button>
                  </div>
                )}

                {(composerExpanded || content || mediaPreview) && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => openFilePicker("image")}
                        className="h-10 rounded-full bg-primary/10 px-4 font-bold text-primary hover:bg-primary/15"
                      >
                        <ImagePlus className="mr-2 h-4 w-4" />
                        <span className="text-xs sm:text-sm">Photo</span>
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => openFilePicker("video")}
                        className="h-10 rounded-full bg-primary/10 px-4 font-bold text-primary hover:bg-primary/15"
                      >
                        <Film className="mr-2 h-4 w-4" />
                        <span className="text-xs sm:text-sm">Video</span>
                      </Button>
                    </div>

                    <Button
                      type="button"
                      onClick={handlePost}
                      disabled={(!content.trim() && !mediaFile) || uploading}
                      className="h-11 min-w-[112px] rounded-full px-5 font-extrabold shadow-md shadow-primary/15 active:scale-[0.97]"
                    >
                      {uploading ? (
                        <>
                          <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                          Posting
                        </>
                      ) : (
                        <>
                          <Send className="mr-2 h-4 w-4" />
                          Post
                        </>
                      )}
                    </Button>
                  </div>
                )}

                {!composerExpanded && !content && !mediaPreview && (
                  <div className="mt-3 flex items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setComposerExpanded(true);
                          openFilePicker("image");
                        }}
                        className="flex items-center gap-2 rounded-full px-2 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                      >
                        <Camera className="h-4 w-4 text-primary" />
                        Photo
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setComposerExpanded(true);
                          openFilePicker("video");
                        }}
                        className="flex items-center gap-2 rounded-full px-2 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                      >
                        <Video className="h-4 w-4 text-primary" />
                        Video
                      </button>
                    </div>

                    <span className="text-[10px] font-medium text-muted-foreground">
                      Keep it friendly
                    </span>
                  </div>
                )}
              </div>
            </section>

            {/* Feed heading */}
            <div className="flex items-center justify-between gap-3 px-1 pt-1">
              <div>
                <div className="flex items-center gap-2">
                  <MessageCircle className="h-5 w-5 text-primary" />
                  <h2 className="text-lg font-extrabold tracking-tight text-foreground sm:text-xl">
                    Room discussions
                  </h2>
                </div>
                <p className="mt-1 text-xs font-medium text-muted-foreground sm:text-sm">
                  Latest conversations from this community
                </p>
              </div>

              <div className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-muted/70 px-3 text-xs font-bold text-muted-foreground">
                <Users className="h-3.5 w-3.5" />
                <span>Community</span>
              </div>
            </div>

            {/* Posts feed */}
            <section className="space-y-4">
              {loadingPosts ? (
                <Card className="rounded-[1.7rem] border border-border/60 bg-card shadow-sm sm:rounded-[2rem]">
                  <CardContent className="flex flex-col items-center justify-center gap-4 p-10 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
                      <RefreshCw className="h-6 w-6 animate-spin text-primary" />
                    </div>
                    <div>
                      <p className="font-bold text-foreground">
                        Loading discussions
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Getting the latest posts from this room
                      </p>
                    </div>
                  </CardContent>
                </Card>
              ) : posts.length === 0 ? (
                <Card className="rounded-[1.7rem] border border-border/60 bg-card shadow-sm sm:rounded-[2rem]">
                  <CardContent className="flex flex-col items-center justify-center px-6 py-14 text-center">
                    <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-[1.7rem] bg-primary/10 text-primary">
                      <MessageCircle className="h-9 w-9" />
                    </div>
                    <h3 className="text-lg font-extrabold text-foreground">
                      It's quiet in here
                    </h3>
                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
                      Be the first to share something with this community.
                      Your post can start the conversation.
                    </p>
                    <Button
                      type="button"
                      onClick={() => {
                        setComposerExpanded(true);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="mt-5 h-11 rounded-full px-6 font-bold"
                    >
                      <Plus className="mr-2 h-4 w-4" />
                      Create first post
                    </Button>
                  </CardContent>
                </Card>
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
                    onPostUpdate={loadPosts}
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
          className={`fixed bottom-24 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-xl shadow-primary/25 transition-all duration-300 hover:scale-105 active:scale-95 sm:right-6 ${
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
