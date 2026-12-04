
import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Clock3,
  Sparkles,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { formatDistanceToNow } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { Notification } from '@/types';
import { offlineDataManager } from '@/services/offlineDataManager';

const Notifications = () => {
  const navigate = useNavigate();

  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [markingRead, setMarkingRead] = useState(false);

  const unreadCount = items.filter(item => !item.isRead).length;

  useEffect(() => {
    let active = true;

    const loadNotifications = async () => {
      try {
        // Load cached notifications first for a faster native-app experience.
        try {
          const cached = await offlineDataManager.getCachedNotifications();

          if (active && cached && cached.length > 0) {
            setItems(
              cached.map((notification: any) => ({
                ...notification,
                createdAt: new Date(notification.createdAt),
              }))
            );
            setLoading(false);
          }
        } catch (error) {
          console.warn('Could not load cached notifications:', error);
        }

        // Refresh from Supabase when the device is online.
        if (navigator.onLine) {
          try {
            const {
              data: { user },
            } = await supabase.auth.getUser();

            if (!active) return;

            if (!user) {
              setLoading(false);
              return;
            }

            const { data, error } = await supabase
              .from('notifications')
              .select('*')
              .eq('user_id', user.id)
              .order('created_at', { ascending: false })
              .limit(100);

            if (error) throw error;

            if (!active) return;

            const mapped = (data || []).map((notification: any) => ({
              id: notification.id,
              title: notification.title,
              message: notification.message,
              type: notification.type,
              isRead: notification.is_read,
              createdAt: new Date(notification.created_at),
              data: notification.data,
            })) as any as Notification[];

            setItems(mapped);

            try {
              await offlineDataManager.cacheNotifications(
                mapped,
                30 * 24 * 60 * 60 * 1000
              );
            } catch (error) {
              console.warn('Could not cache notifications:', error);
            }
          } catch (error) {
            console.error('Error refreshing notifications:', error);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadNotifications();

    return () => {
      active = false;
    };
  }, []);

  const markAllRead = async () => {
    if (markingRead || unreadCount === 0) return;

    setMarkingRead(true);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return;

      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', user.id)
        .eq('is_read', false);

      if (error) throw error;

      const updatedItems = items.map(notification => ({
        ...notification,
        isRead: true,
      }));

      setItems(updatedItems);

      try {
        await offlineDataManager.cacheNotifications(
          updatedItems,
          30 * 24 * 60 * 60 * 1000
        );
      } catch (error) {
        console.warn('Could not update notification cache:', error);
      }
    } catch (error) {
      console.error('Could not mark notifications as read:', error);
    } finally {
      setMarkingRead(false);
    }
  };

  const goBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const getNotificationIcon = (type: string) => {
    switch (type?.toLowerCase()) {
      case 'like':
      case 'reaction':
        return '❤️';
      case 'comment':
        return '💬';
      case 'follow':
      case 'friend':
        return '👤';
      case 'message':
        return '✉️';
      case 'mention':
        return '@';
      case 'share':
        return '↗';
      default:
        return null;
    }
  };

  const formatNotificationDate = (date: Date) => {
    try {
      return formatDistanceToNow(date, { addSuffix: true });
    } catch {
      return 'Recently';
    }
  };

  return (
    <main className="fixed inset-0 z-50 flex h-[100dvh] w-full flex-col overflow-hidden bg-background text-foreground">

      {/* Premium native-style header */}
      <header className="relative z-20 flex w-full shrink-0 items-center gap-3 border-b border-border/50 bg-background/90 px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-2xl sm:px-5 md:px-8">

        <Button
          variant="ghost"
          size="icon"
          onClick={goBack}
          aria-label="Go back"
          className="h-11 w-11 shrink-0 rounded-full bg-muted/60 transition-all hover:bg-muted active:scale-95"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
              Notifications
            </h1>

            {unreadCount > 0 && (
              <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-2 text-[11px] font-bold text-primary-foreground">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </div>

          <p className="mt-0.5 truncate text-xs font-medium text-muted-foreground sm:text-sm">
            {unreadCount > 0
              ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`
              : 'You are all caught up'}
          </p>
        </div>

        {unreadCount > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={markAllRead}
            disabled={markingRead}
            className="h-10 shrink-0 gap-1.5 rounded-full px-3 text-xs font-bold text-primary hover:bg-primary/10 sm:px-4 sm:text-sm"
          >
            {markingRead ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
            ) : (
              <CheckCheck className="h-4 w-4" />
            )}

            <span className="hidden sm:inline">Mark all read</span>
            <span className="sm:hidden">Read all</span>
          </Button>
        )}
      </header>

      {/* Notification content */}
      <section className="min-h-0 w-full flex-1 overflow-y-auto overscroll-contain">

        <div className="w-full px-3 pb-8 pt-5 sm:px-5 sm:pt-6 md:px-8 md:pt-8 lg:px-10">

          {/* Section heading */}
          {items.length > 0 && (
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold tracking-tight sm:text-lg">
                  Your activity
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                  Stay updated with what's happening.
                </p>
              </div>

              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Bell className="h-5 w-5" />
              </div>
            </div>
          )}

          {/* Loading state */}
          {loading && items.length === 0 ? (
            <div className="w-full space-y-3">
              {[1, 2, 3, 4, 5].map(index => (
                <div
                  key={index}
                  className="flex w-full animate-pulse items-start gap-3 rounded-2xl border border-border/50 bg-card/70 p-4"
                >
                  <div className="h-12 w-12 shrink-0 rounded-2xl bg-muted" />

                  <div className="min-w-0 flex-1 space-y-3 py-1">
                    <div className="h-3.5 w-2/5 rounded-full bg-muted" />
                    <div className="h-3 w-4/5 rounded-full bg-muted" />
                    <div className="h-2.5 w-1/4 rounded-full bg-muted" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (

            /* Empty state */
            <div className="flex min-h-[60vh] w-full flex-col items-center justify-center px-5 text-center">

              <div className="relative mb-6">
                <div className="absolute inset-0 scale-150 rounded-full bg-primary/10 blur-2xl" />

                <div className="relative flex h-24 w-24 items-center justify-center rounded-[2rem] border border-border/60 bg-card shadow-sm">
                  <BellOff className="h-11 w-11 text-muted-foreground" />
                </div>

                <div className="absolute -right-2 -top-2 flex h-9 w-9 items-center justify-center rounded-full border-4 border-background bg-primary text-primary-foreground">
                  <Sparkles className="h-4 w-4" />
                </div>
              </div>

              <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">
                Nothing new yet
              </h2>

              <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
                When someone interacts with your posts, follows you, or sends
                you an update, you'll find it here.
              </p>

              <Button
                variant="outline"
                onClick={goBack}
                className="mt-6 h-11 rounded-full border-border/70 px-6 font-semibold"
              >
                Back to WizChat
              </Button>
            </div>

          ) : (

            /* Notification list */
            <div className="flex w-full flex-col gap-2.5 sm:gap-3">

              {items.map(notification => {
                const unread = !notification.isRead;
                const icon = getNotificationIcon(notification.type);

                return (
                  <article
                    key={notification.id}
                    className={`group relative flex w-full items-start gap-3 overflow-hidden rounded-[1.35rem] border p-3.5 transition-colors duration-200 sm:gap-4 sm:p-4 md:p-5 ${
                      unread
                        ? 'border-primary/25 bg-primary/[0.055]'
                        : 'border-border/50 bg-card'
                    }`}
                  >
                    {/* Unread accent */}
                    {unread && (
                      <div className="absolute bottom-3 left-0 top-3 w-[3px] rounded-r-full bg-primary" />
                    )}

                    {/* Notification icon */}
                    <div
                      className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl sm:h-14 sm:w-14 ${
                        unread
                          ? 'bg-primary/10 text-primary'
                          : 'bg-muted/80 text-muted-foreground'
                      }`}
                    >
                      {icon ? (
                        <span className="text-xl" aria-hidden="true">
                          {icon}
                        </span>
                      ) : (
                        <Bell className="h-5 w-5 sm:h-6 sm:w-6" />
                      )}
                    </div>

                    {/* Notification information */}
                    <div className="min-w-0 flex-1 pt-0.5">

                      <div className="flex items-start gap-2">
                        <h3 className={`min-w-0 flex-1 break-words text-sm sm:text-[15px] ${
                          unread
                            ? 'font-extrabold text-foreground'
                            : 'font-semibold text-foreground'
                        }`}>
                          {notification.title}
                        </h3>

                        {unread && (
                          <span
                            className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-primary"
                            aria-label="Unread"
                          />
                        )}
                      </div>

                      <p className="mt-1.5 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-muted-foreground sm:text-sm">
                        {notification.message}
                      </p>

                      <div className="mt-3 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground sm:text-xs">
                        <Clock3 className="h-3.5 w-3.5 shrink-0" />
                        <time>
                          {formatNotificationDate(notification.createdAt)}
                        </time>

                        {unread && (
                          <>
                            <span className="mx-1 h-1 w-1 rounded-full bg-primary/50" />
                            <span className="font-bold text-primary">
                              New
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Offline information */}
          {!navigator.onLine && items.length > 0 && (
            <div className="mt-5 flex items-center justify-center gap-2 rounded-2xl border border-border/50 bg-muted/50 px-4 py-3 text-center text-xs font-medium text-muted-foreground">
              <Bell className="h-4 w-4 shrink-0" />
              Showing your saved notifications while offline
            </div>
          )}

        </div>
      </section>
    </main>
  );
};

export default Notifications;
