
import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clapperboard, ChevronRight, Play, Eye } from 'lucide-react';

interface ReelsPromoCardProps {
  reels?: {
    id: string;
    imageUrl?: string;
    videoUrl?: string;
    content?: string;
    user?: any;
    viewCount?: number;
  }[];
  /** Rotating index of this promo card occurrence within the feed */
  promoIndex?: number;
}

/**
 * Modern Reels preview card for the Home feed.
 * Displays the complete video or image without cropping.
 */
const ReelsPromoCard: React.FC<ReelsPromoCardProps> = ({
  reels = [],
  promoIndex = 0,
}) => {
  const navigate = useNavigate();

  const reel = useMemo(() => {
    if (!reels.length) return null;
    const idx = ((promoIndex % reels.length) + reels.length) % reels.length;
    return reels[idx];
  }, [reels, promoIndex]);

  const open = () => {
    if (reel?.id) {
      navigate(`/reels?reel=${reel.id}`);
    } else {
      navigate('/reels');
    }
  };

  return (
    <button
      type="button"
      onClick={open}
      aria-label="Watch Reels"
      className="group block w-full overflow-hidden rounded-2xl border border-border/60 bg-card text-left text-card-foreground shadow-sm"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border/40">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary/20 to-primary/5 text-primary ring-1 ring-primary/20">
            <Clapperboard className="h-4.5 w-4.5" strokeWidth={2.2} />
          </div>

          <div className="flex flex-col">
            <span className="text-sm font-semibold tracking-tight text-foreground">
              Reels
            </span>
            <span className="text-xs text-muted-foreground">
              {reel ? 'Recommended for you' : 'Watch trending videos'}
            </span>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
          Watch all
          <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </div>

      {/* Taller preview with complete video visibility */}
      <div className="relative w-full overflow-hidden bg-black aspect-[4/5] min-h-[460px] max-h-[560px]">
        {reel?.videoUrl ? (
          <video
            src={`${reel.videoUrl}#t=0.1`}
            className="absolute inset-0 h-full w-full object-contain"
            muted
            playsInline
            preload="metadata"
            aria-hidden="true"
          />
        ) : reel?.imageUrl ? (
          <img
            src={reel.imageUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-contain"
            loading="lazy"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-primary/40 via-primary/15 to-black" />
        )}

        {/* Subtle bottom gradient for readable text */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent pointer-events-none" />

        {/* Clean glass play icon - no circle and no animation */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="flex items-center justify-center text-white/95 drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]">
            <Play
              className="h-12 w-12 fill-white/20"
              strokeWidth={1.8}
            />
          </div>
        </div>

        {/* Bottom info */}
        <div className="absolute inset-x-0 bottom-0 p-4 space-y-2 pointer-events-none">
          {reel?.content && (
            <p className="line-clamp-2 text-sm font-medium leading-relaxed text-white/95 drop-shadow-md">
              {reel.content}
            </p>
          )}

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {reel?.user?.avatar || reel?.user?.photoURL ? (
                <img
                  src={reel.user.avatar || reel.user.photoURL}
                  alt=""
                  className="w-6 h-6 rounded-full border border-white/20 object-cover"
                />
              ) : null}

              <span className="text-xs font-medium text-white/80">
                {reel?.user?.name || 'Unknown creator'}
              </span>
            </div>

            {reel?.viewCount !== undefined && (
              <div className="flex items-center gap-1 text-xs text-white/70">
                <Eye className="w-3.5 h-3.5" />
                <span>
                  {reel.viewCount > 1000
                    ? `${(reel.viewCount / 1000).toFixed(1)}K`
                    : reel.viewCount}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </button>
  );
};

export default ReelsPromoCard;
