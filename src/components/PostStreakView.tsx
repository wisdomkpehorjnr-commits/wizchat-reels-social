import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Camera, Share, Loader2 } from 'lucide-react';
import { toPng } from 'html-to-image';
import { Button } from './ui/button';
import { supabase } from '@/integrations/supabase/client';
import { MediaService } from '@/services/mediaService';
import { useToast } from '@/hooks/use-toast';
import { useImageCache } from '@/hooks/useImageCache';

interface Props {
  post: any;
  onClose: () => void;
  children: ReactNode;
}

const dataUrlToBlob = async (url: string) => (await fetch(url)).blob();

/**
 * Bake the blur into an ordinary image before html-to-image runs.
 * CSS backdrop-filter is not consistently rendered into downloaded canvases,
 * while this local data URL is captured identically on every device.
 */
async function createBlurredBackdrop(sourceUrl: string): Promise<string> {
  const response = await fetch(sourceUrl);
  if (!response.ok) throw new Error('Backdrop image could not be loaded');

  const objectUrl = URL.createObjectURL(await response.blob());
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();

    const viewportWidth = Math.max(1, window.innerWidth);
    const viewportHeight = Math.max(1, window.innerHeight);
    const longEdge = 1280;
    const canvas = document.createElement('canvas');
    if (viewportHeight >= viewportWidth) {
      canvas.height = longEdge;
      canvas.width = Math.max(1, Math.round(longEdge * viewportWidth / viewportHeight));
    } else {
      canvas.width = longEdge;
      canvas.height = Math.max(1, Math.round(longEdge * viewportHeight / viewportWidth));
    }

    const context = canvas.getContext('2d');
    if (!context) throw new Error('Backdrop canvas is unavailable');

    // Overscan prevents transparent edges around the blurred image.
    const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight) * 1.18;
    const drawWidth = image.naturalWidth * scale;
    const drawHeight = image.naturalHeight * scale;
    const blurRadius = Math.max(28, Math.round(Math.max(canvas.width, canvas.height) * 0.038));

    context.filter = `blur(${blurRadius}px) saturate(1.12)`;
    context.drawImage(
      image,
      (canvas.width - drawWidth) / 2,
      (canvas.height - drawHeight) / 2,
      drawWidth,
      drawHeight,
    );
    context.filter = 'none';

    return canvas.toDataURL('image/jpeg', 0.9);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const PostStreakView = ({ post, onClose, children }: Props) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const backdropTaskRef = useRef<Promise<string> | null>(null);
  const [bakedBackdrop, setBakedBackdrop] = useState('');
  const [busy, setBusy] = useState<'shot' | 'story' | null>(null);
  const { toast } = useToast();
  const backdropSource = post.imageUrl || (Array.isArray(post.imageUrls) ? post.imageUrls[0] : '') || '';
  const { cachedUrl: cachedBackdropSource } = useImageCache(backdropSource || undefined);
  const originalWidth = document.querySelector(`[data-post-id="${post.id}"]`)?.getBoundingClientRect().width;

  useEffect(() => {
    let active = true;
    setBakedBackdrop('');

    if (!cachedBackdropSource) {
      backdropTaskRef.current = null;
      return () => { active = false; };
    }

    const task = createBlurredBackdrop(cachedBackdropSource);
    backdropTaskRef.current = task;
    task.then((url) => {
      if (active) setBakedBackdrop(url);
    }).catch((error) => {
      console.debug('[Streak] Blurred backdrop could not be prepared:', error);
    });

    return () => { active = false; };
  }, [cachedBackdropSource]);

  const waitForImages = async (root: HTMLElement) => {
    await Promise.all(Array.from(root.querySelectorAll('img')).map(async (image) => {
      if (!image.complete) {
        await new Promise<void>((resolve) => {
          image.addEventListener('load', () => resolve(), { once: true });
          image.addEventListener('error', () => resolve(), { once: true });
        });
      }
      await image.decode().catch(() => undefined);
    }));
  };

  const capture = async () => {
    const screen = screenRef.current;
    if (!screen) throw new Error('Streak screen is unavailable');

    // If capture is tapped immediately, finish the in-flight baked backdrop first.
    await backdropTaskRef.current?.catch(() => undefined);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await document.fonts.ready;
    await waitForImages(screen);

    return toPng(screen, {
      pixelRatio: 2,
      cacheBust: false,
      skipFonts: true,
      filter: (node) => !(node instanceof HTMLElement && node.dataset.streakControls === 'true'),
    });
  };

  const handleScreenshot = async () => {
    setBusy('shot');
    try {
      const url = await capture();
      const a = document.createElement('a');
      a.href = url;
      a.download = `wizchat-post-${post.id}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast({ title: 'Screenshot downloaded' });
    } catch {
      toast({ title: 'Could not take screenshot', description: 'Please try again' });
    }
    setBusy(null);
  };

  const handleShareStory = async () => {
    setBusy('story');
    try {
      // Stories use the same full-screen capture as downloads: card plus glass,
      // with the camera/share controls excluded by the capture filter above.
      const blob = await dataUrlToBlob(await capture());
      const file = new File([blob], `streak-${post.id}.png`, { type: 'image/png' });
      const mediaUrl = await MediaService.uploadStreakMedia(file);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Authentication is required');
      const { error } = await supabase.from('stories').insert({
        user_id: user.id,
        content: '',
        media_url: mediaUrl,
        media_type: 'image',
        source_post_id: post.id,
      });
      if (error) throw error;
      window.dispatchEvent(new Event('story-created'));
      toast({ title: 'Shared to your story' });
      onClose();
    } catch {
      toast({ title: 'Could not share to story', description: 'Please try again when online' });
    }
    setBusy(null);
  };

  return createPortal(
    <motion.div
      ref={screenRef}
      role="dialog"
      aria-modal="true"
      aria-label="Streak post"
      className="fixed inset-0 z-[300] flex flex-col items-center justify-center overflow-hidden p-4 bg-muted"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      {bakedBackdrop && (
        <img
          src={bakedBackdrop}
          alt=""
          aria-hidden="true"
          data-streak-backdrop="ready"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      )}
      <div className="pointer-events-none absolute inset-0 bg-background/40" />

      <div
        data-streak-controls="true"
        className="absolute top-4 left-4 z-10 flex gap-3"
        onClick={(event) => event.stopPropagation()}
      >
        <Button
          variant="ghost"
          size="icon"
          title="Screenshot"
          aria-label="Screenshot"
          onClick={handleScreenshot}
          disabled={!!busy}
          className="h-11 w-11 rounded-full bg-card/70 backdrop-blur-xl border border-border/60 text-muted-foreground hover:text-muted-foreground active:scale-95 transition-transform"
        >
          {busy === 'shot' ? <Loader2 className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" strokeWidth={2.8} />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          title="Share to story"
          aria-label="Share to story"
          onClick={handleShareStory}
          disabled={!!busy}
          className="h-11 w-11 rounded-full bg-card/70 backdrop-blur-xl border border-border/60 text-muted-foreground hover:text-muted-foreground active:scale-95 transition-transform"
        >
          {busy === 'story' ? <Loader2 className="w-5 h-5 animate-spin" /> : <Share className="w-5 h-5" strokeWidth={2.8} />}
        </Button>
      </div>

      <motion.div
        initial={{ scale: 0.9, y: 30 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ type: 'spring', damping: 22, stiffness: 260 }}
        className="relative w-full max-w-2xl max-h-[calc(100dvh-10rem)] overflow-y-auto"
        style={originalWidth ? { maxWidth: originalWidth } : undefined}
        onClick={(event) => event.stopPropagation()}
      >
        <div ref={frameRef} className="relative">
          {children}
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
};

export default PostStreakView;
