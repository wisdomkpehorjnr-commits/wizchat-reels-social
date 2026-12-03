
import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCheck,
  Bell,
  BellOff,
  Circle,
  Loader2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { Notification } from '@/types';
import { offlineDataManager } from '@/services/offlineDataManager';

const Notifications = () => {
  const navigate = useNavigate();

  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [markingRead, setMarkingRead] = useState(false);

  useEffect(() => {
    let active = true;

    const loadNotifications = async () => {
      try {
        const cached = await offlineDataManager.getCachedNotifications();

        if (!active) return;

        if (cached && cached.length > 0) {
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

          const mapped = (data || []).map((notification: any) => ({
            id: notification.id,
            title: notification.title,
            message: notification.message,
            type: notification.type,
            isRead: notification.is_read,
            createdAt: new Date(notification.created_at),
            data: notification.data,
          })) as Notification[];

          if (!active) return;

          setItems(mapped);

          try {
            await offlineDataManager.cacheNotifications(
              mapped,
              30 * 24 * 60 * 60 * 1000
            );
          } catch (cacheError) {
            console.warn('Could not cache notifications:', cacheError);
          }
        } catch (error) {
          console.error('Error loading notifications:', error);
        }
      }

      if (active) {
        setLoading(false);
      }
    };

    loadNotifications();

    return () => {
      active = false;
    };
  }, []);

  const unreadCount = items.filter((notification) => !notification.isRead).length;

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

      setItems((previous) =>
        previous.map((notification) => ({
          ...notification,
          isRead: true,
        }))
      );

      try {
        const updatedItems = items.map((notification) => ({
          ...notification,
          isRead: true,
        }));

        await offlineDataManager.cacheNotifications(
          updatedItems,
          30 * 24 * 60 * 60 * 1000
        );
      } catch (cacheError) {
        console.warn('Could not update notification cache:', cacheError);
      }
    } catch (error) {
      console.error('Error marking notifications as read:', error);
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

  return (
    <main className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-background">

      {/* Native mobile toolbar */}
      <header className="z-10 shrink-0 border-b border-border/50 bg-background/95 backdrop-blur-xl">
        <div className="mx-auto flex min-h-[62px] w-full max-w-2xl items-center gap-3 px-3 sm:px-5">

          <button
            type="button"
            onClick={goBack}
            aria-label="Go back"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted active:scale-95"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold tracking-tight text-foreground">
              Notifications
            </h1>

            <p className="text-[11px] text-muted-foreground">
              {unreadCount > 0
                ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`
                : 'You are all caught up'}
            </p>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              disabled={markingRead}
              className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 active:scale-95 disabled:opacity-50"
            >
              {markingRead ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCheck className="h-4 w-4" />
              )}
              <span>Read all</span>
            </button>
          )}
        </div>
      </header>

      {/* Notification content */}
      <section className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-2xl px-3 pb-10 pt-3 sm:px-5">

          {loading && items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24">
              <Loader2 className="mb-3 h-7 w-7 animate-spin text-primary" />
              <p className="text-sm font-medium text-muted-foreground">
                Loading notifications
              </p>
            </div>
          ) : items.length === 0 ? (
            <div className="flex min-h-[55vh] flex-col items-center justify-center px-6 text-center">
              <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-primary/10">
                <BellOff className="h-9 w-9 text-primary" />
              </div>

              <h2 className="text-lg font-bold text-foreground">
                You're all caught up
              </h2>

              <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
                When something happens on WizChat, your notifications
                will appear here.
              </p>

              <button
                type="button"
                onClick={() => navigate('/')}
                className="mt-6 rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition-transform active:scale-95"
              >
                Back to Home
              </button>
            </div>
          ) : (
            <>
              <div className="mb-3 flex items-center gap-2 px-1 pt-1">
                <Bell className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-bold text-foreground">
                  Recent activity
                </h2>
              </div>

              <div className="overflow-hidden rounded-2xl border border-border/50 bg-card">
                {items.map((notification, index) => (
                  <article
                    key={notification.id}
                    className={`relative flex gap-3 px-3 py-4 transition-colors sm:px-4 ${
                      !notification.isRead
                        ? 'bg-primary/[0.045]'
                        : 'bg-transparent'
                    } ${
                      index !== items.length - 1
                        ? 'border-b border-border/40'
                        : ''
                    }`}
                  >
                    <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10">
                      <Bell className="h-[18px] w-[18px] text-primary" />

                      {!notification.isRead && (
                        <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-card bg-primary" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3
                          className={`text-[13px] leading-snug text-foreground ${
                            !notification.isRead
                              ? 'font-bold'
                              : 'font-semibold'
                          }`}
                        >
                          {notification.title}
                        </h3>

                        {!notification.isRead && (
                          <Circle className="mt-1 h-2 w-2 shrink-0 fill-primary text-primary" />
                        )}
                      </div>

                      <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                        {notification.message}
                      </p>

                      <p className="mt-2 text-[11px] font-medium text-muted-foreground/75">
                        {formatDistanceToNow(
                          new Date(notification.createdAt),
                          { addSuffix: true }
                        )}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>
      </section>
    </main>
  );
};

export default Notifications;
