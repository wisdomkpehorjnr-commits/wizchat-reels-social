
import { useState, useRef, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import Layout from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent } from '@/components/ui/card';
import { dataService } from '@/services/dataService';
import { Message, Chat } from '@/types';
import { Send, ArrowLeft, Users } from 'lucide-react';

const ChatRoom = () => {
  const { chatId } = useParams<{ chatId: string }>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [chat, setChat] = useState<Chat | null>(null);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const loadChatData = async () => {
      if (!chatId) return;

      try {
        if (navigator.onLine) {
          const chats = await dataService.getChats();
          const currentChat = chats.find(c => c.id === chatId);
          setChat(currentChat || null);

          const chatMessages = await dataService.getMessages(chatId);
          setMessages(chatMessages);
        } else {
          const localMessages = await (
            await import('@/services/localMessageService')
          ).localMessageService.getMessages(chatId);

          setMessages(localMessages);
          setChat(null);
        }
      } catch (error) {
        console.error('Error loading chat data:', error);

        try {
          const localMessages = await (
            await import('@/services/localMessageService')
          ).localMessageService.getMessages(chatId);

          setMessages(localMessages);
        } catch (e) {
          console.error('Failed to load local messages:', e);
        }
      } finally {
        setLoading(false);
      }
    };

    loadChatData();
  }, [chatId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = async () => {
    if (!newMessage.trim() || !chat) return;

    try {
      const message = await dataService.sendMessage(chat.id, newMessage);
      setMessages(prev => [...prev, message]);
      setNewMessage('');
    } catch (error) {
      console.error('Error sending message:', error);
    }
  };

  const formatTime = (date: Date) => {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  };

  if (loading) {
    return (
      <Layout>
        <div className="flex min-h-[calc(100dvh-8rem)] w-full items-center justify-center px-4 md:min-h-[calc(100dvh-4rem)]">
          <div className="text-center">
            <div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-[3px] border-primary/20 border-t-primary" />
            <p className="text-sm font-medium text-muted-foreground">
              Loading chat...
            </p>
          </div>
        </div>
      </Layout>
    );
  }

  if (!chat) {
    return (
      <Layout>
        <div className="flex min-h-[calc(100dvh-8rem)] w-full flex-col items-center justify-center gap-3 px-4 text-center md:min-h-[calc(100dvh-4rem)]">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
            <Users className="h-7 w-7 text-muted-foreground" />
          </div>

          <h2 className="text-lg font-bold text-foreground">
            Chat not found
          </h2>

          <p className="text-sm text-muted-foreground">
            This conversation could not be loaded.
          </p>

          <Link to="/chat">
            <Button className="mt-2 rounded-full px-6">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to chats
            </Button>
          </Link>
        </div>
      </Layout>
    );
  }

  const chatTitle = chat.isGroup
    ? chat.name
    : chat.participants.find(p => p.id !== 'current-user')?.name;

  const otherParticipant = chat.participants.find(
    p => p.id !== 'current-user'
  );

  return (
    <Layout>
      <main className="flex h-[calc(100dvh-8rem)] min-h-[28rem] w-full flex-col overflow-hidden bg-background md:h-[calc(100dvh-4rem)]">
        <header className="flex w-full shrink-0 items-center gap-3 border-b border-border/70 bg-background/95 px-3 py-3 backdrop-blur-xl sm:px-5 md:px-8">
          <Link to="/chat" aria-label="Back to chats">
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 shrink-0 rounded-full"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
          </Link>

          <div className="flex min-w-0 flex-1 items-center gap-3">
            {chat.isGroup ? (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Users className="h-5 w-5" />
              </div>
            ) : (
              <Avatar className="h-11 w-11 shrink-0 ring-2 ring-primary/15">
                <AvatarImage src={otherParticipant?.photoURL} />
                <AvatarFallback>
                  {otherParticipant?.name?.charAt(0) || '?'}
                </AvatarFallback>
              </Avatar>
            )}

            <div className="min-w-0 flex-1">
              <h2 className="truncate text-base font-bold text-foreground sm:text-lg">
                {chatTitle}
              </h2>

              {chat.isGroup && (
                <p className="text-xs font-medium text-muted-foreground">
                  {chat.participants.length} participants
                </p>
              )}
            </div>
          </div>
        </header>

        <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5 md:px-8">
            <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
              {messages.length === 0 && (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
                    <Send className="h-6 w-6 text-primary" />
                  </div>

                  <p className="font-semibold text-foreground">
                    Start the conversation
                  </p>

                  <p className="mt-1 text-sm text-muted-foreground">
                    Send a message to get things going.
                  </p>
                </div>
              )}

              {messages.map(message => {
                const isOwn = message.userId === 'current-user';

                return (
                  <div
                    key={message.id}
                    className={`flex w-full ${
                      isOwn ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <div
                      className={`flex max-w-[88%] items-end gap-2 sm:max-w-[75%] md:max-w-[65%] ${
                        isOwn ? 'flex-row-reverse' : ''
                      }`}
                    >
                      {!isOwn && (
                        <Avatar className="mb-1 h-7 w-7 shrink-0">
                          <AvatarImage src={message.user.photoURL} />
                          <AvatarFallback className="text-xs">
                            {message.user.name.charAt(0)}
                          </AvatarFallback>
                        </Avatar>
                      )}

                      <div
                        className={`min-w-0 rounded-2xl px-4 py-3 shadow-sm ${
                          isOwn
                            ? 'rounded-br-md bg-primary text-primary-foreground'
                            : 'rounded-bl-md border border-border/60 bg-card text-card-foreground'
                        }`}
                      >
                        {chat.isGroup && !isOwn && (
                          <p className="mb-1 text-xs font-bold text-primary">
                            {message.user.name}
                          </p>
                        )}

                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed sm:text-[15px]">
                          {message.content}
                        </p>

                        <p
                          className={`mt-1.5 text-right text-[10px] font-medium ${
                            isOwn
                              ? 'text-primary-foreground/70'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {formatTime(message.timestamp)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}

              <div ref={messagesEndRef} />
            </div>
          </div>

          <footer className="w-full shrink-0 border-t border-border/70 bg-background/95 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:px-5 md:px-8">
            <form
              className="mx-auto flex w-full max-w-5xl items-center gap-2"
              onSubmit={e => {
                e.preventDefault();
                handleSendMessage();
              }}
            >
              <Input
                value={newMessage}
                onChange={e => setNewMessage(e.target.value)}
                placeholder="Type a message..."
                className="h-12 min-w-0 flex-1 rounded-full border-border/70 bg-muted/50 px-5 text-sm"
              />

              <Button
                type="submit"
                disabled={!newMessage.trim()}
                size="icon"
                className="h-12 w-12 shrink-0 rounded-full"
                aria-label="Send message"
              >
                <Send className="h-5 w-5" />
              </Button>
            </form>
          </footer>
        </section>
      </main>
    </Layout>
  );
};

export default ChatRoom;
