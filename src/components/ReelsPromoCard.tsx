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
 * Matches post card proportions with subtle hover lift.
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
      className="group block w-full overflow-hidden rounded-2xl border border-border/60 bg-card text-left text-card-foreground shadow-sm transition-all duration-300 hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.995]"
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

        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
          Watch all
          <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>

      {/* Preview - matches post aspect ratio better */}
      <div className="relative w-full overflow-hidden bg-black aspect-[4/5] max-h-[500px]">
        {reel?.videoUrl ? (
          <video
            src={`${reel.videoUrl}#t=0.1`}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            muted
            playsInline
            preload="metadata"
            aria-hidden="true"
          />
        ) : reel?.imageUrl ? (
          <img
            src={reel.imageUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-primary/40 via-primary/15 to-black" />
        )}

        {/* Gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

        {/* Center play button with pulse */}
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-white/30 bg-black/40 text-white shadow-2xl backdrop-blur-md transition-all duration-300 group-hover:scale-110 group-hover:bg-primary/80">
            <Play className="ml-1 h-7 w-7 fill-white text-white" />
            <div className="absolute inset-0 rounded-full bg-white/20 animate-ping opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
        </div>

        {/* Bottom info */}
        <div className="absolute inset-x-0 bottom-0 p-4 space-y-2">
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
                <span>{reel.viewCount > 1000 ? `${(reel.viewCount/1000).toFixed(1)}K` : reel.viewCount}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </button>
  );
};

export default ReelsPromoCard;
