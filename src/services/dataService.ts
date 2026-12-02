import { supabase } from '@/integrations/supabase/client';
import { Post, PostTextStyle, User, Comment, Reaction, Chat, Message, MessageReaction } from '@/types';
import { mediaService } from '@/services/mediaService';

const POSTS_WITH_RELATIONS_SELECT = `
  *,
  user:user_id (
    id,
    name,
    username,
    email,
    avatar,
    is_verified
  ),
  comments:comments (
    id,
    user_id,
    post_id,
    content,
    created_at,
    user:user_id (
      id,
      name,
      username,
      email,
      avatar
    )
  ),
  likes:likes (
    id,
    user_id
  )
`;

const mapPostsFromQuery = (rows: any[], currentUserId?: string): Post[] => {
  return (rows || []).map((post: any) => {
    const likes = (post.likes as any[]) || [];
    const isLiked = currentUserId ? likes.some((like) => like.user_id === currentUserId) : false;

    let imageUrls = undefined;
    let imageUrl = post.image_url;

    if (Array.isArray(post.image_urls) && post.image_urls.length > 0) {
      imageUrls = post.image_urls;
    } else if (post.image_url) {
      imageUrls = [post.image_url];
    }

    return {
      id: post.id,
      userId: post.user_id,
      user: post.user as User,
      content: post.content,
      imageUrl,
      imageUrls,
      videoUrl: post.video_url,
      mediaType: post.media_type as 'text' | 'image' | 'video',
      textStyle: post.text_style as PostTextStyle | undefined,
      isReel: post.is_reel,
      likes,
      likeCount: likes.length,
      isLiked,
      comments: ((post.comments as any[]) || []).map(comment => ({
        id: comment.id,
        userId: comment.user_id,
        user: comment.user as User,
        postId: comment.post_id,
        content: comment.content,
        createdAt: new Date(comment.created_at)
      })),
      reactions: [],
      hashtags: [],
      createdAt: new Date(post.created_at),
      expiresAt: post.expires_at ? new Date(post.expires_at) : undefined
    };
  });
};

export const dataService = {
  async getPostById(postId: string): Promise<Post | undefined> {
    const { data: { user } } = await supabase.auth.getUser();
    const { data, error } = await supabase.from('posts')
      .select(POSTS_WITH_RELATIONS_SELECT).eq('id', postId).maybeSingle();
    if (error) throw error;
    return data ? mapPostsFromQuery([data], user?.id)[0] : undefined;
  },

  async getPosts(): Promise<Post[]> {
    const { data: { user: currentUser } } = await supabase.auth.getUser();
    
    const { data, error } = await supabase
      .from('posts')
      .select(POSTS_WITH_RELATIONS_SELECT)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching posts:', error);
      throw error;
    }

    return mapPostsFromQuery(data || [], currentUser?.id);
  },

  async getPostsByUser(userId: string): Promise<Post[]> {
    const { data: { user: currentUser } } = await supabase.auth.getUser();

    const { data, error } = await supabase
      .from('posts')
      .select(POSTS_WITH_RELATIONS_SELECT)
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching user posts:', error);
      throw error;
    }

    return mapPostsFromQuery(data || [], currentUser?.id);
  },

  async createPost(postData: any): Promise<Post> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    console.log('Creating post with data:', postData);

    // Simple, reliable insert data
    const insertData: any = {
      user_id: user.id,
      content: postData.content || '',
      media_type: postData.mediaType === 'image' ? 'image' : 'text',
      is_reel: false
    };
    if (postData.textStyle && insertData.media_type === 'text') {
      insertData.text_style = postData.textStyle;
    }

    // Video / reel support
    if (postData.videoUrl) {
      insertData.video_url = postData.videoUrl;
      insertData.media_type = 'video';
      insertData.is_reel = true;
    }


    // Handle images - store first image in image_url column
    if (postData.imageUrls && Array.isArray(postData.imageUrls) && postData.imageUrls.length > 0) {
      // Store first image URL (the database only has image_url column, not image_urls)
      insertData.image_url = postData.imageUrls[0];
      insertData.image_urls = postData.imageUrls;
      insertData.media_type = 'image';
      console.log('Setting image_url to first image:', insertData.image_url);
    } else if (postData.imageUrl) {
      insertData.image_url = postData.imageUrl;
      insertData.media_type = 'image';
      console.log('Setting image_url:', insertData.image_url);
    }

    console.log('Insert data:', insertData);

    let { data, error } = await supabase
      .from('posts')
      .insert(insertData)
      .select(`
        *,
        user:user_id (
          id,
          name,
          username,
          email,
          avatar,
          is_verified
        )
      `)
      .single();

    const schemaError = error as { code?: string; message?: string } | null;
    const missingTextStyleColumn = Boolean(
      insertData.text_style &&
      schemaError &&
      (schemaError.code === '42703' || schemaError.code === 'PGRST204') &&
      schemaError.message?.toLowerCase().includes('text_style')
    );
    let textStylePersisted = true;
    if (missingTextStyleColumn) {
      console.warn('Post text styling column is not deployed yet; retrying post without persisted styling.');
      const compatibleInsertData = { ...insertData };
      delete compatibleInsertData.text_style;
      textStylePersisted = false;
      ({ data, error } = await supabase
        .from('posts')
        .insert(compatibleInsertData)
        .select(`
          *,
          user:user_id (
            id,
            name,
            username,
            email,
            avatar,
            is_verified
          )
        `)
        .single());
    }

    if (error) {
      console.error('Error creating post:', error);
      throw error;
    }

    console.log('Post created successfully:', data.id);
    console.log('Created post data:', data);

    // Convert single image_url to imageUrls array for consistency
    let imageUrls = undefined;
    if (Array.isArray(data.image_urls) && data.image_urls.length > 0) {
      imageUrls = data.image_urls;
    } else if (data.image_url) {
      imageUrls = [data.image_url];
      console.log('Setting imageUrls from image_url:', imageUrls);
    }

    return {
      id: data.id,
      userId: data.user_id,
      user: data.user as User,
      content: data.content,
      imageUrl: data.image_url,
      imageUrls: imageUrls,
      videoUrl: data.video_url,
      mediaType: data.media_type as 'text' | 'image' | 'video',
      textStyle: (('text_style' in data ? data.text_style : undefined) as PostTextStyle | undefined) || postData.textStyle,
      textStylePersisted,
      isReel: data.is_reel,
      likes: [],
      comments: [],
      reactions: [],
      hashtags: [],
      createdAt: new Date(data.created_at)
    };
  },

  async likePost(postId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // Check if like already exists
    const { data: existingLike } = await supabase
      .from('likes')
      .select('id')
      .eq('post_id', postId)
      .eq('user_id', user.id)
      .single();

    if (existingLike) {
      // Unlike
      const { error } = await supabase
        .from('likes')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', user.id);

      if (error) throw error;
    } else {
      // Like
      const { error } = await supabase
        .from('likes')
        .insert({
          post_id: postId,
          user_id: user.id
        });

      if (error) throw error;
    }
  },

  async unlikePost(postId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase
      .from('likes')
      .delete()
      .eq('post_id', postId)
      .eq('user_id', user.id);

    if (error) {
      console.error('Error unliking post:', error);
      throw error;
    }
  },

  async getLikes(postId: string): Promise<any[]> {
    const { data, error } = await supabase
      .from('likes')
      .select(`
        *,
        user:user_id (
          id,
          name,
          username,
          email,
          avatar,
          is_verified
        )
      `)
      .eq('post_id', postId);

    if (error) {
      console.error('Error fetching likes:', error);
      throw error;
    }

    return data.map(like => ({
      id: like.id,
      postId: like.post_id,
      userId: like.user_id,
      user: like.user,
      createdAt: new Date(like.created_at)
    }));
  },

  async savePost(postId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // Check if post is already saved
    const { data: existingSave } = await supabase
      .from('saved_posts')
      .select('id')
      .eq('post_id', postId)
      .eq('user_id', user.id)
      .single();

    if (existingSave) {
      // Unsave
      const { error } = await supabase
        .from('saved_posts')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', user.id);

      if (error) throw error;
    } else {
      // Save
      const { error } = await supabase
        .from('saved_posts')
        .insert({
          post_id: postId,
          user_id: user.id
        });

      if (error) throw error;
    }
  },

  async getComments(postId: string): Promise<Comment[]> {
    const { data, error } = await supabase
      .from('comments')
      .select(`
        *,
        user:user_id (
          id,
          name,
          username,
          email,
          avatar,
          is_verified
        )
      `)
      .eq('post_id', postId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching comments:', error);
      throw error;
    }

    const ids = (data || []).map((c: any) => c.id);
    let likeRows: any[] = [];
    if (ids.length) {
      const { data: likes } = await supabase
        .from('comment_likes')
        .select('comment_id, user_id')
        .in('comment_id', ids);
      likeRows = likes || [];
    }
    const { data: { user } } = await supabase.auth.getUser();

    return data.map(comment => ({
      id: comment.id,
      userId: comment.user_id,
      user: comment.user as User,
      postId: comment.post_id,
      parentId: (comment as any).parent_id || null,
      likes: likeRows.filter(l => l.comment_id === comment.id).length,
      isLiked: !!user && likeRows.some(l => l.comment_id === comment.id && l.user_id === user.id),
      content: comment.content,
      createdAt: new Date(comment.created_at)
    })) as any;
  },

  async toggleCommentLike(commentId: string): Promise<boolean> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data: existing } = await supabase
      .from('comment_likes')
      .select('id')
      .eq('comment_id', commentId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (existing) {
      await supabase.from('comment_likes').delete().eq('id', existing.id);
      return false;
    }
    await supabase.from('comment_likes').insert({ comment_id: commentId, user_id: user.id });
    return true;
  },

  async updateComment(commentId: string, content: string): Promise<void> {
    const { error } = await supabase.from('comments').update({ content }).eq('id', commentId);
    if (error) throw error;
  },

  async createComment(postId: string, content: string, parentId?: string | null): Promise<Comment> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('comments')
      .insert({
        post_id: postId,
        user_id: user.id,
        content: content,
        parent_id: parentId || null
      })

      .select(`
        *,
        user:user_id (
          id,
          name,
          username,
          email,
          avatar,
          is_verified
        )
      `)
      .single();

    if (error) {
      console.error('Error creating comment:', error);
      throw error;
    }

    return {
      id: data.id,
      postId: data.post_id,
      userId: data.user_id,
      content: data.content,
      user: data.user as User,
      createdAt: new Date(data.created_at)
    };
  },

  async reactToPost(postId: string, emoji: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase
      .from('reactions')
      .insert({
        post_id: postId,
        user_id: user.id,
        emoji: emoji
      });

    if (error) {
      console.error('Error reacting to post:', error);
      throw error;
    }
  },

  async getFriends(): Promise<any[]> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
  
    const { data, error } = await supabase
      .from('friends')
      .select(`
        *,
        requester:profiles!friends_requester_id_fkey (
          id,
          name,
          username,
          email,
          avatar,
          is_verified
        ),
        addressee:profiles!friends_addressee_id_fkey (
          id,
          name,
          username,
          email,
          avatar,
          is_verified
        )
      `)
      .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`);
  
    if (error) {
      console.error('Error fetching friends:', error);
      throw error;
    }
  
    return data.map(friend => ({
      id: friend.id,
      requesterId: friend.requester_id,
      addresseeId: friend.addressee_id,
      status: friend.status,
      createdAt: new Date(friend.created_at),
      updatedAt: new Date(friend.updated_at),
      requester: friend.requester as User,
      addressee: friend.addressee as User,
    }));
  },

  async searchUsers(searchTerm: string): Promise<User[]> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
  
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .ilike('name', `%${searchTerm}%`)
      .limit(10);
  
    if (error) {
      console.error('Error searching users:', error);
      throw error;
    }
  
    return data.map(profile => ({
      id: profile.id,
      name: profile.name,
      username: profile.username,
      email: profile.email,
      photoURL: profile.avatar,
      avatar: profile.avatar,
      bio: profile.bio,
      location: profile.location,
      website: profile.website,
      birthday: profile.birthday ? new Date(profile.birthday) : undefined,
      gender: profile.gender,
      pronouns: profile.pronouns,
      coverImage: profile.cover_image,
      isPrivate: profile.is_private,
      followerCount: profile.follower_count,
      followingCount: profile.following_count,
      profileViews: profile.profile_views,
      createdAt: new Date(profile.created_at),
    }));
  },

  async sendFriendRequest(addresseeId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
  
    const { error } = await supabase
      .from('friends')
      .insert({
        requester_id: user.id,
        addressee_id: addresseeId,
        status: 'pending'
      });
  
    if (error) {
      console.error('Error sending friend request:', error);
      throw error;
    }
  },

  async acceptFriendRequest(friendId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
  
    const { error } = await supabase
      .from('friends')
      .update({ status: 'accepted' })
      .eq('id', friendId)
      .eq('addressee_id', user.id);
  
    if (error) {
      console.error('Error accepting friend request:', error);
      throw error;
    }
  },

  async unfriend(friendId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
  
    const { error } = await supabase
      .from('friends')
      .delete()
      .eq('id', friendId);
  
    if (error) {
      console.error('Error unfriending user:', error);
      throw error;
    }
  },

  async createNotification(userId: string, type: string, title: string, message: string, data?: any): Promise<void> {
    const { error } = await supabase
      .from('notifications')
      .insert({
        user_id: userId,
        type,
        title,
        message,
        data,
        is_read: false
      });

    if (error) {
      console.error('Error creating notification:', error);
      throw error;
    }
  },

  async checkIfFollowing(userId: string): Promise<boolean> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;

    const { data } = await supabase
      .from('follows')
      .select('id')
      .eq('follower_id', user.id)
      .eq('following_id', userId)
      .maybeSingle();

    return !!data;
  },

  async getNotifications(): Promise<any[]> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
  
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
  
    if (error) {
      console.error('Error fetching notifications:', error);
      throw error;
    }
  
    return data.map(notification => ({
      id: notification.id,
      userId: notification.user_id,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      data: notification.data,
      isRead: notification.is_read,
      createdAt: new Date(notification.created_at)
    }));
  },

  async markNotificationAsRead(notificationId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
  
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId)
      .eq('user_id', user.id);
  
    if (error) {
      console.error('Error marking notification as read:', error);
      throw error;
    }
  },

  async updatePost(postId: string, updates: { content?: string; imageUrl?: string; videoUrl?: string }) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // Map camelCase keys to the database's snake_case columns
    const payload: { content?: string; image_url?: string; video_url?: string } = {};
    if (updates.content !== undefined) payload.content = updates.content;
    if (updates.imageUrl !== undefined) payload.image_url = updates.imageUrl;
    if (updates.videoUrl !== undefined) payload.video_url = updates.videoUrl;

    const { data, error } = await supabase
      .from('posts')
      .update(payload)
      .eq('id', postId)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async deletePost(postId: string) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase
      .from('posts')
      .delete()
      .eq('id', postId)
      .eq('user_id', user.id);

    if (error) throw error;
  },

  async updateStory(storyId: string, updates: { content?: string; mediaUrl?: string }) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // Map camelCase keys to the database's snake_case columns
    const payload: { content?: string; media_url?: string } = {};
    if (updates.content !== undefined) payload.content = updates.content;
    if (updates.mediaUrl !== undefined) payload.media_url = updates.mediaUrl;

    const { data, error } = await supabase
      .from('stories')
      .update(payload)
      .eq('id', storyId)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async deleteStory(storyId: string) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase
      .from('stories')
      .delete()
      .eq('id', storyId)
      .eq('user_id', user.id);

    if (error) throw error;
  },

  async getChats(): Promise<Chat[]> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    try {
      // First get chats where user is a participant
      const { data: userChats, error: chatError } = await supabase
        .from('chat_participants')
        .select('chat_id')
        .eq('user_id', user.id);

      if (chatError) {
        console.error('Error fetching user chats:', chatError);
        throw chatError;
      }

      if (!userChats || userChats.length === 0) return [];

      const chatIds = userChats.map(uc => uc.chat_id);

      const { data, error } = await supabase
        .from('chats')
        .select(`
          *,
          chat_participants (
            user_id,
            role,
            joined_at,
            profiles (
              id,
              name,
              username,
              email,
              avatar
            )
          )
        `)
        .in('id', chatIds)
        .order('updated_at', { ascending: false });

      if (error) {
        console.error('Error fetching chats:', error);
        throw error;
      }

      if (!data) return [];

      return data.map(chat => {
        // Get all participants including current user for proper chat identification
        const allParticipants = (chat.chat_participants as any[])?.filter(p => p.profiles).map(p => ({
          id: p.profiles.id,
          name: p.profiles.name,
          username: p.profiles.username,
          email: p.profiles.email,
          photoURL: p.profiles.avatar,
          avatar: p.profiles.avatar,
          bio: '',
          followerCount: 0,
          followingCount: 0,
          profileViews: 0,
          createdAt: new Date(),
          role: p.role
        })) as User[] || [];

        // For display purposes, show other participants (not current user)
        const displayParticipants = allParticipants.filter(p => p.id !== user.id);

        return {
          id: chat.id,
          participants: displayParticipants,
          allParticipants: allParticipants, // Keep all participants for matching
          isGroup: chat.is_group || false,
          name: chat.name,
          description: chat.description,
          avatar: chat.avatar_url,
          lastActivity: new Date(chat.updated_at || chat.created_at),
          createdAt: new Date(chat.created_at),
          creatorId: chat.creator_id,
          inviteCode: chat.invite_code,
          isPublic: chat.is_public,
          memberCount: chat.member_count,
          unreadCount: 0,
          lastMessage: null
        };
      });
    } catch (error) {
      console.error('Error in getChats:', error);
      throw error;
    }
  },

  async createChat(participantIds: string[], isGroup: boolean = false, name?: string, description?: string): Promise<Chat> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    try {
      const { data: chatId, error } = await supabase.rpc('create_chat_with_participants', {
        p_participant_ids: participantIds,
        p_is_group: isGroup,
        p_name: name,
        p_description: description
      });

      if (error) {
        console.error('Error creating chat:', error);
        throw new Error(`Failed to create chat: ${error.message}`);
      }

      const { data: chatData, error: fetchError } = await supabase
        .from('chats')
        .select(`
          *,
          chat_participants (
            user_id,
            role,
            joined_at,
            profiles (
              id,
              name,
              username,
              avatar,
              email
            )
          )
        `)
        .eq('id', chatId)
        .single();

      if (fetchError) {
        console.error('Error fetching created chat:', fetchError);
        throw new Error('Failed to fetch created chat');
      }

      const participants_data = chatData.chat_participants?.filter((p: any) => p.profiles).map((p: any) => ({
        id: p.profiles.id,
        name: p.profiles.name,
        username: p.profiles.username,
        avatar: p.profiles.avatar,
        email: p.profiles.email,
        photoURL: p.profiles.avatar,
        bio: '',
        followerCount: 0,
        followingCount: 0,
        profileViews: 0,
        createdAt: new Date(),
        role: p.role
      })) || [];

      return {
        id: chatData.id,
        name: chatData.name,
        isGroup: chatData.is_group,
        participants: participants_data as User[],
        lastMessage: null,
        unreadCount: 0,
        createdAt: new Date(chatData.created_at),
        lastActivity: new Date(chatData.created_at),
        avatar: chatData.avatar_url
      };
    } catch (error) {
      console.error('Chat creation failed:', error);
      throw error;
    }
  },

  async getMessages(chatId: string): Promise<Message[]> {
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('chat_id', chatId)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error fetching messages:', error);
      throw error;
    }

    // Fetch profiles for all unique user IDs
    const userIds = [...new Set(data.map(m => m.user_id))];
    const { data: profiles } = await supabase
      .from('profiles')
      .select('*')
      .in('id', userIds);
    const profileMap = new Map((profiles || []).map(p => [p.id, p]));

    // Build a map of reply-to messages for quick lookup
    const replyToIds = data.filter(m => m.reply_to_id).map(m => m.reply_to_id!);
    const messageMap = new Map(data.map(m => [m.id, m]));

    return data.map(msg => {
      let frontendType: 'text' | 'image' | 'video' | 'voice' | 'audio' | 'document' = msg.type as any;
      if (msg.type === 'text') {
        if (msg.media_url && msg.duration && msg.duration > 0 && !msg.content) frontendType = 'voice';
        else if (msg.media_url && msg.media_url.match(/\.(mp3|wav|ogg|m4a|aac|webm)$/i)) frontendType = 'audio';
        else if (msg.media_url && !msg.duration) frontendType = 'document';
      }

      const profile = profileMap.get(msg.user_id);
      const userObj: User = {
        id: profile?.id || msg.user_id,
        name: profile?.name || 'Unknown',
        username: profile?.username || '',
        email: profile?.email || '',
        avatar: profile?.avatar || '',
        photoURL: profile?.avatar || '',
        createdAt: new Date(profile?.created_at || Date.now()),
        followerCount: profile?.follower_count || 0,
        followingCount: profile?.following_count || 0,
        profileViews: profile?.profile_views || 0,
      };

      // Resolve reply-to message
      let replyToMessage: Message | undefined;
      if (msg.reply_to_id) {
        const replyRow = messageMap.get(msg.reply_to_id);
        if (replyRow) {
          const replyProfile = profileMap.get(replyRow.user_id);
          replyToMessage = {
            id: replyRow.id, chatId: replyRow.chat_id, userId: replyRow.user_id,
            user: { id: replyProfile?.id || replyRow.user_id, name: replyProfile?.name || 'Unknown', username: replyProfile?.username || '', email: '', avatar: replyProfile?.avatar || '', photoURL: replyProfile?.avatar || '', createdAt: new Date(), followerCount: 0, followingCount: 0, profileViews: 0 },
            content: replyRow.content, type: replyRow.type as any, mediaUrl: replyRow.media_url,
            timestamp: new Date(replyRow.created_at), seen: replyRow.seen,
          };
        }
      }

      return {
        id: msg.id,
        chatId: msg.chat_id,
        userId: msg.user_id,
        user: userObj,
        content: msg.content,
        type: frontendType,
        mediaUrl: msg.media_url,
        duration: msg.duration,
        seen: msg.seen,
        timestamp: new Date(msg.created_at),
        replyToId: msg.reply_to_id || undefined,
        replyToMessage,
        fileName: msg.media_url ? msg.media_url.split('/').pop()?.split('?')[0] : undefined
      };
    });
  },

  async sendMessage(chatId: string, content: string): Promise<Message> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('messages')
      .insert({
        chat_id: chatId,
        user_id: user.id,
        content: content,
        type: 'text'
      })
      .select('*')
      .single();

    if (error) {
      console.error('Error sending message:', error);
      throw error;
    }

    // Fetch sender profile
    const { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    return {
      id: data.id,
      chatId: data.chat_id,
      userId: data.user_id,
      user: {
        id: profile?.id || user.id,
        name: profile?.name || 'User',
        username: profile?.username || '',
        email: profile?.email || '',
        avatar: profile?.avatar || '',
        photoURL: profile?.avatar || '',
        createdAt: new Date(profile?.created_at || Date.now()),
        followerCount: profile?.follower_count || 0,
        followingCount: profile?.following_count || 0,
        profileViews: profile?.profile_views || 0,
      },
      content: data.content,
      type: data.type as 'text',
      mediaUrl: data.media_url,
      duration: data.duration,
      seen: data.seen,
      timestamp: new Date(data.created_at)
    };
  },

  async createVoiceMessage(chatId: string, audioUrl: string, duration: number): Promise<Message> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // Use 'text' type since DB constraint only allows 'text', 'image', 'video'
    // Voice messages are identified by duration > 0 in frontend
    const { data, error } = await supabase
      .from('messages')
      .insert({
        chat_id: chatId,
        user_id: user.id,
        content: '',
        type: 'text',
        media_url: audioUrl,
        duration: duration
      })
      .select('*')
      .single();

    if (error) {
      console.error('Error creating voice message:', error);
      throw error;
    }

    const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single();

    return {
      id: data.id,
      chatId: data.chat_id,
      userId: data.user_id,
      user: { id: profile?.id || user.id, name: profile?.name || 'User', username: profile?.username || '', email: profile?.email || '', avatar: profile?.avatar || '', photoURL: profile?.avatar || '', createdAt: new Date(), followerCount: 0, followingCount: 0, profileViews: 0 },
      content: data.content,
      type: 'voice' as const,
      mediaUrl: data.media_url,
      duration: data.duration,
      seen: data.seen,
      timestamp: new Date(data.created_at),
      fileName: `voice_${Date.now()}.webm`
    };
  },

  async createMediaMessage(chatId: string, mediaUrl: string, mediaType: 'image' | 'video'): Promise<Message> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('messages')
      .insert({
        chat_id: chatId,
        user_id: user.id,
        content: '',
        type: mediaType,
        media_url: mediaUrl
      })
      .select('*')
      .single();

    if (error) {
      console.error('Error creating media message:', error);
      throw error;
    }

    const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single();

    return {
      id: data.id,
      chatId: data.chat_id,
      userId: data.user_id,
      user: { id: profile?.id || user.id, name: profile?.name || 'User', username: profile?.username || '', email: profile?.email || '', avatar: profile?.avatar || '', photoURL: profile?.avatar || '', createdAt: new Date(), followerCount: 0, followingCount: 0, profileViews: 0 },
      content: data.content,
      type: data.type as 'image' | 'video',
      mediaUrl: data.media_url,
      duration: data.duration,
      seen: data.seen,
      timestamp: new Date(data.created_at)
    };
  },

  async editMessage(messageId: string, newContent: string): Promise<Message> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('messages')
      .update({ content: newContent })
      .eq('id', messageId)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (error) {
      console.error('Error editing message:', error);
      throw error;
    }

    const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single();

    return {
      id: data.id,
      chatId: data.chat_id,
      userId: data.user_id,
      user: { id: profile?.id || user.id, name: profile?.name || 'User', username: profile?.username || '', email: profile?.email || '', avatar: profile?.avatar || '', photoURL: profile?.avatar || '', createdAt: new Date(), followerCount: 0, followingCount: 0, profileViews: 0 },
      content: data.content,
      type: data.type as 'text' | 'voice' | 'image' | 'video',
      mediaUrl: data.media_url,
      duration: data.duration,
      seen: data.seen,
      timestamp: new Date(data.created_at)
    };
  },

  async deleteMessage(messageId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase
      .from('messages')
      .delete()
      .eq('id', messageId)
      .eq('user_id', user.id); // Only allow deleting own messages

    if (error) {
      console.error('Error deleting message:', error);
      throw error;
    }
  },

  async addMessageReaction(messageId: string, emoji: string): Promise<MessageReaction> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // Check if user already has ANY reaction on this message (only one reaction per user per message)
    const { data: existingReaction } = await supabase
      .from('message_reactions')
      .select('id, emoji')
      .eq('message_id', messageId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (existingReaction) {
      if (existingReaction.emoji === emoji) {
        // Same emoji - toggle off
        await supabase
          .from('message_reactions')
          .delete()
          .eq('id', existingReaction.id);
        throw new Error('Reaction removed');
      } else {
        // Different emoji - replace it
        await supabase
          .from('message_reactions')
          .update({ emoji: emoji })
          .eq('id', existingReaction.id);
        
        const { data } = await supabase
          .from('message_reactions')
          .select('*')
          .eq('id', existingReaction.id)
          .single();

        if (data) {
          return {
            id: data.id,
            messageId: data.message_id,
            userId: data.user_id,
            emoji: data.emoji,
            createdAt: new Date(data.created_at)
          };
        }
      }
    }

    // No existing reaction - insert new one
    const { data, error } = await supabase
      .from('message_reactions')
      .insert({
        message_id: messageId,
        user_id: user.id,
        emoji: emoji
      })
      .select()
      .single();

    if (error) {
      console.error('Error adding reaction:', error);
      throw error;
    }

    return {
      id: data.id,
      messageId: data.message_id,
      userId: data.user_id,
      emoji: data.emoji,
      createdAt: new Date(data.created_at)
    };
  },

  async blockUser(userId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // Update friend relationship to blocked status
    const { error } = await supabase
      .from('friends')
      .update({ status: 'blocked' })
      .or(`requester_id.eq.${user.id}.and.addressee_id.eq.${userId},requester_id.eq.${userId}.and.addressee_id.eq.${user.id}`);

    if (error) {
      // If no existing relationship, create one
      await supabase
        .from('friends')
        .insert({
          requester_id: user.id,
          addressee_id: userId,
          status: 'blocked'
        });
    }
  },

  async getMessageReactions(messageId: string): Promise<MessageReaction[]> {
    const { data, error } = await supabase
      .from('message_reactions')
      .select('*')
      .eq('message_id', messageId);

    if (error) {
      console.error('Error fetching reactions:', error);
      throw error;
    }

    // Fetch user data separately if needed
    const reactionsWithUsers = await Promise.all(
      data.map(async (reaction) => {
        const { data: userData } = await supabase
          .from('profiles')
          .select('id, name, username, avatar, is_verified')
          .eq('id', reaction.user_id)
          .single();

        return {
          id: reaction.id,
          messageId: reaction.message_id,
          userId: reaction.user_id,
          user: userData as User | undefined,
          emoji: reaction.emoji,
          createdAt: new Date(reaction.created_at)
        };
      })
    );

    return reactionsWithUsers;
  },

  async removeMessageReaction(reactionId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase
      .from('message_reactions')
      .delete()
      .eq('id', reactionId)
      .eq('user_id', user.id);

    if (error) {
      console.error('Error removing reaction:', error);
      throw error;
    }
  },

  async pinMessage(chatId: string, messageId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase
      .from('pinned_messages')
      .insert({
        chat_id: chatId,
        message_id: messageId,
        pinned_by: user.id
      });

    if (error) {
      console.error('Error pinning message:', error);
      throw error;
    }
  },

  async unpinMessage(chatId: string, messageId: string): Promise<void> {
    const { error } = await supabase
      .from('pinned_messages')
      .delete()
      .eq('chat_id', chatId)
      .eq('message_id', messageId);

    if (error) {
      console.error('Error unpinning message:', error);
      throw error;
    }
  },

  async getPinnedMessages(chatId: string): Promise<Message[]> {
    const { data, error } = await supabase
      .from('pinned_messages')
      .select('message_id')
      .eq('chat_id', chatId);

    if (error) {
      console.error('Error fetching pinned messages:', error);
      throw error;
    }

    if (!data || data.length === 0) return [];

    const msgIds = data.map((item: any) => item.message_id);
    const { data: msgs } = await supabase.from('messages').select('*').in('id', msgIds);
    if (!msgs) return [];

    const userIds = [...new Set(msgs.map(m => m.user_id))];
    const { data: profiles } = await supabase.from('profiles').select('*').in('id', userIds);
    const profileMap = new Map((profiles || []).map(p => [p.id, p]));

    return msgs.map((msg: any) => {
      const profile = profileMap.get(msg.user_id);
      return {
        id: msg.id,
        chatId: msg.chat_id,
        userId: msg.user_id,
        user: { id: profile?.id || msg.user_id, name: profile?.name || 'Unknown', username: profile?.username || '', email: '', avatar: profile?.avatar || '', photoURL: profile?.avatar || '', createdAt: new Date(), followerCount: 0, followingCount: 0, profileViews: 0 },
        content: msg.content,
        type: msg.type as 'text' | 'voice' | 'image' | 'video',
        mediaUrl: msg.media_url,
        duration: msg.duration,
        seen: msg.seen,
        timestamp: new Date(msg.created_at),
        isPinned: true
      };
    });
  },

  async pinPost(postId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    const now = new Date();
    const { error } = await supabase
      .from('pinned_posts')
      .insert({
        user_id: user.id,
        post_id: postId,
        pinned_at: now.toISOString(),
      });
    if (error) throw error;
  },
  async getActivePinnedPosts(): Promise<string[]> {
    const now = new Date();
    const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('pinned_posts')
      .select('post_id, pinned_at')
      .gte('pinned_at', since);
    if (error) throw error;
    return data?.map(row => row.post_id) ?? [];
  },


  async createGroup(groupData: { name: string; description: string; isPublic: boolean; members: string[]; avatarFile?: File | null }): Promise<{ group: any; chatId: string }> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const cleanedName = groupData.name.trim();
    const cleanedDescription = (groupData.description || '').trim();

    if (!cleanedName) {
      throw new Error('Group name is required');
    }

    const uniqueMemberIds = Array.from(new Set((groupData.members || []).filter(id => id && id !== user.id)));

    let groupAvatarUrl: string | null = null;
    if (groupData.avatarFile) {
      try {
        groupAvatarUrl = await mediaService.uploadChatMedia(groupData.avatarFile);
      } catch (e) {
        console.error('Failed to upload group avatar (continuing without it):', e);
        groupAvatarUrl = null;
      }
    }

    // 1) Create the actual group chat first so the user always gets a working conversation
    const { data: rawChatId, error: chatError } = await supabase.rpc('create_chat_with_participants', {
      p_participant_ids: uniqueMemberIds,
      p_is_group: true,
      p_name: cleanedName,
      p_description: cleanedDescription || null,
    });

    if (chatError || !rawChatId) {
      console.error('Error creating group chat via RPC:', chatError);
      throw new Error(chatError?.message || 'Failed to create group chat');
    }

    const chatId = String(rawChatId);

    // 2) Keep chat metadata aligned for chat list display
    const { error: chatUpdateError } = await supabase
      .from('chats')
      .update({
        member_count: uniqueMemberIds.length + 1,
        is_public: !!groupData.isPublic,
        avatar_url: groupAvatarUrl,
      })
      .eq('id', chatId);

    if (chatUpdateError) {
      console.error('Error updating group chat metadata:', chatUpdateError);
    }

    // 3) Best-effort sync to legacy groups/group_members tables.
    // We avoid INSERT ... SELECT returning here because private groups are hidden until membership exists.
    let group: any = {
      id: chatId,
      name: cleanedName,
      description: cleanedDescription,
      is_private: !groupData.isPublic,
      created_by: user.id,
      member_count: uniqueMemberIds.length + 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    try {
      const groupId = chatId;
      const inviteCode = Math.random().toString(36).slice(2, 14);
      const groupInsert = {
        id: groupId,
        name: cleanedName,
        description: cleanedDescription,
        is_private: !groupData.isPublic,
        created_by: user.id,
        invite_code: inviteCode,
        member_count: uniqueMemberIds.length + 1,
      };

      const { error: groupError } = await supabase
        .from('groups')
        .insert(groupInsert);

      if (groupError) {
        throw groupError;
      }

      const groupMembersPayload = [
        { group_id: groupId, user_id: user.id, role: 'admin' },
        ...uniqueMemberIds.map((id) => ({
          group_id: groupId,
          user_id: id,
          role: 'member',
        })),
      ];

      const { error: membersError } = await supabase
        .from('group_members')
        .insert(groupMembersPayload);

      if (membersError) {
        throw membersError;
      }

      group = {
        ...groupInsert,
        created_at: group.created_at,
        updated_at: group.updated_at,
      };
    } catch (groupSyncError) {
      console.error('Error syncing group metadata tables:', groupSyncError);
    }

    // 4) Welcome message (non-blocking)
    const { error: welcomeError } = await supabase.from('messages').insert({
      chat_id: chatId,
      user_id: user.id,
      content: `👋 Welcome to "${cleanedName}"! This group was just created. Say hello!`,
      type: 'text',
    });

    if (welcomeError) {
      console.error('Error inserting welcome message:', welcomeError);
    }

    return { group, chatId };
  },

  async getUserGroups(userId: string): Promise<any[]> {
    const { data, error } = await supabase
      .from('group_members')
      .select(`
        group_id,
        groups (
          id,
          name,
          description,
          is_private,
          invite_code,
          created_by,
          member_count,
          created_at,
          updated_at
        )
      `)
      .eq('user_id', userId);

    if (error) {
      console.error('Error fetching user groups:', error);
      throw error;
    }

    return data.filter((item: any) => item.groups).map((item: any) => ({
      id: item.groups.id,
      name: item.groups.name,
      description: item.groups.description,
      isPrivate: item.groups.is_private,
      inviteCode: item.groups.invite_code,
      createdBy: item.groups.created_by,
      memberCount: item.groups.member_count,
      createdAt: new Date(item.groups.created_at),
      updatedAt: new Date(item.groups.updated_at),
    }));
  },

  async joinTopicRoom(roomId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // Upsert (insert if not exists; don't fail if exists)
    const { error } = await supabase
      .from('room_participants')
      .upsert([
        { room_id: roomId, user_id: user.id }
      ], { onConflict: 'room_id,user_id', ignoreDuplicates: true });
    if (error) {
      console.error('Failed to insert/join room:', error);
      throw new Error(error.message || 'Failed to join topic (insert)');
    }
    // Confirm join exists (retry if needed, since RLS policies may delay insert visibility)
    let joined = false;
    let details = null;
    for (let i = 0; i < 3; i++) {
      await new Promise(res => setTimeout(res, 250));
      const { data, error } = await supabase
        .from('room_participants')
        .select('id')
        .eq('room_id', roomId)
        .eq('user_id', user.id)
        .single();
      if (data) { joined = true; break; }
      details = error;
    }
    if (!joined) {
      console.error('Join confirmation failed!', details);
      throw new Error('Failed to confirm join. Please try again or relogin.');
    }
  },

  async getCustomEmojis(): Promise<any[]> {
    const { data, error } = await supabase
      .from('custom_emojis')
      .select('*')
      .eq('is_public', true);

    if (error) {
      console.error('Error fetching custom emojis:', error);
      throw error;
    }

    return data.map(emoji => ({
      id: emoji.id,
      name: emoji.name,
      imageUrl: emoji.image_url,
      createdBy: emoji.created_by,
      isPublic: emoji.is_public,
      createdAt: new Date(emoji.created_at)
    }));
  },

  async getSiteLogo(): Promise<string> {
    const { data, error } = await supabase
      .from('site_settings')
      .select('setting_value')
      .eq('setting_key', 'site_logo')
      .single();

    if (error) {
      console.error('Error fetching site logo:', error);
      return '';
    }

    return data.setting_value || '';
  },

  async updateSiteLogo(logoUrl: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase
      .from('site_settings')
      .upsert({
        setting_key: 'site_logo',
        setting_value: logoUrl,
        updated_by: user.id
      });

    if (error) {
      console.error('Error updating site logo:', error);
      throw error;
    }
  },

  addComment: async (postId: string, content: string): Promise<Comment> => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('comments')
      .insert({
        post_id: postId,
        user_id: user.id,
        content: content
      })
      .select(`
        *,
        user:user_id (
          id,
          name,
          username,
          email,
          avatar,
          is_verified
        )
      `)
      .single();

    if (error) {
      console.error('Error adding comment:', error);
      throw error;
    }

    return {
      id: data.id,
      postId: data.post_id,
      userId: data.user_id,
      content: data.content,
      user: {
        ...data.user,
        photoURL: data.user.avatar,
        followerCount: 0,
        followingCount: 0,
        profileViews: 0,
        createdAt: new Date()
      } as User,
      createdAt: new Date(data.created_at)
    };
  },
};