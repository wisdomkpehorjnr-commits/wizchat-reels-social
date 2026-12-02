import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';

interface AutoPlayVideoProps {
  videoUrl: string;
  posterUrl?: string;
}

type Dimensions = { width: number; height: number };

const DB_NAME = 'wizchat_watched_videos';
const DB_VERSION = 1;
const STORE_NAME = 'videos';

// Card sizing: the card always has the video's own shape, so the whole video is visible
// (nothing is cropped, stretched or blurred). Landscape videos stay short; portrait videos
// get a taller card. Only a video taller than 9:16 gets a slightly narrower picture, and on
// large screens the card is capped at 85% of the screen height so it never runs off the screen.
const MIN_RATIO = 9 / 16;
const MAX_VIDEO_HEIGHT = '85vh';

// Autoplay rules: start when at least half of the visible area is covered by the card,
// stop (and cancel the download) once less than a fifth is still on screen.
const PLAY_AT = 0.5;
const STOP_BELOW = 0.2;

// Several cards can be on screen at once, but only one video plays: the card that covers the most
// of the screen and sits closest to its middle. A playing card keeps playing unless another card
// is clearly better placed, so videos never flip back and forth while scrolling.
type Candidate = {
  coverage: number;
  centerDistance: number;
  play: () => void;
  stop: () => void;
};

const SWITCH_MARGIN = 0.15;
const candidates = new Map<object, Candidate>();
let currentWinner: object | null = null;

function arbitratePlayback() {
  let best: object | null = null;
  let bestScore = -Infinity;

  for (const [key, candidate] of Array.from(candidates.entries())) {
    const isWinner = key === currentWinner;

    if (candidate.coverage < (isWinner ? STOP_BELOW : PLAY_AT)) continue;

    const score = candidate.coverage * 2 - candidate.centerDistance + (isWinner ? SWITCH_MARGIN : 0);

    if (score > bestScore) {
      best = key;
      bestScore = score;
    }
  }

  if (best === currentWinner) return;

  const previous = currentWinner ? candidates.get(currentWinner) : undefined;
  currentWinner = best;

  previous?.stop();

  if (best) {
    candidates.get(best)?.play();
  }
}

let databasePromise: Promise<IDBDatabase> | null = null;
let globalMuted = true;

const registeredVideos = new Set<HTMLVideoElement>();
const muteListeners = new Set<(muted: boolean) => void>();

// Retain measured dimensions when Home remounts the video component.
const videoDimensions = new Map<string, Dimensions>();
const dimensionProbes = new Map<string, Promise<Dimensions | null>>();

function setGlobalMuted(muted: boolean) {
  globalMuted = muted;

  registeredVideos.forEach((video) => {
    video.muted = muted;
  });

  muteListeners.forEach((listener) => listener(muted));
}

function subscribeToGlobalMute(listener: (muted: boolean) => void) {
  muteListeners.add(listener);
  listener(globalMuted);

  return () => {
    muteListeners.delete(listener);
  };
}

function openVideoDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'url' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    databasePromise = null;
    throw error;
  });

  return databasePromise;
}

// Videos that were already saved on this device still play from the saved copy.
async function getCachedVideo(url: string): Promise<Blob | null> {
  const database = await openVideoDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).get(url);

    request.onsuccess = () => {
      resolve(request.result?.blob instanceof Blob ? request.result.blob : null);
    };

    request.onerror = () => reject(request.error);
  });
}

// Reads only the video's header (width and height) so the card gets the right size before it plays.
function probeVideoDimensions(url: string): Promise<Dimensions | null> {
  const existing = dimensionProbes.get(url);
  if (existing) return existing;

  const probe = new Promise<Dimensions | null>((resolve) => {
    const video = document.createElement('video');
    let finished = false;

    const finish = (result: Dimensions | null) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      resolve(result);
    };

    const timer = window.setTimeout(() => finish(null), 8000);

    video.preload = 'metadata';
    video.muted = true;
    video.onloadedmetadata = () =>
      finish(
        video.videoWidth && video.videoHeight
          ? { width: video.videoWidth, height: video.videoHeight }
          : null
      );
    video.onerror = () => finish(null);
    video.src = url;
  }).then((result) => {
    if (!result) dimensionProbes.delete(url);
    return result;
  });

  dimensionProbes.set(url, probe);
  return probe;
}

export default function AutoPlayVideo({
  videoUrl,
  posterUrl,
}: AutoPlayVideoProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const objectUrlRef = useRef<string | null>(null);
  const visibleRef = useRef(false);
  const mountedRef = useRef(false);
  const sourceReadyRef = useRef(false);
  const tokenRef = useRef(0);
  const keyRef = useRef<object>({});
  const resumeTimeRef = useRef(0);

  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [isMuted, setIsMuted] = useState(globalMuted);
  const [dimensions, setDimensions] = useState<Dimensions | null>(
    videoDimensions.get(videoUrl) || null
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    registeredVideos.add(video);
    video.muted = globalMuted;

    const unsubscribe = subscribeToGlobalMute(setIsMuted);

    return () => {
      unsubscribe();
      registeredVideos.delete(video);
    };
  }, []);

  // Stop everything: pause, forget the source so the browser cancels any download, show the poster again.
  const stopPlayback = useCallback(() => {
    tokenRef.current += 1;

    const video = videoRef.current;

    if (video) {
      if (sourceReadyRef.current && video.currentTime > 0) {
        resumeTimeRef.current = video.currentTime;
      }

      video.pause();
      video.playbackRate = 1;

      if (video.getAttribute('src')) {
        video.removeAttribute('src');
        video.load();
      }
    }

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    sourceReadyRef.current = false;

    if (mountedRef.current) {
      setIsLoading(false);
    }
  }, []);

  const startPlayback = useCallback(async () => {
    const video = videoRef.current;

    if (!video || !visibleRef.current || document.hidden) return;

    const token = ++tokenRef.current;

    video.muted = globalMuted;
    setHasError(false);

    if (!sourceReadyRef.current) {
      setIsLoading(true);

      let source = videoUrl;
      let createdObjectUrl: string | null = null;

      try {
        const cached = await getCachedVideo(videoUrl);

        if (cached) {
          createdObjectUrl = URL.createObjectURL(cached);
          source = createdObjectUrl;
        }
      } catch {
        // No saved copy: stream from the network.
      }

      // Scrolled away (or another video took over) while we were checking.
      if (token !== tokenRef.current || !visibleRef.current || document.hidden) {
        if (createdObjectUrl) URL.revokeObjectURL(createdObjectUrl);
        return;
      }

      objectUrlRef.current = createdObjectUrl;
      video.preload = 'auto';
      video.src = source;
      sourceReadyRef.current = true;
    }

    try {
      await video.play();
    } catch (error) {
      // Interrupted because the card scrolled away, or the browser blocked autoplay.
      console.info('Automatic video playback did not start:', error);
    }
  }, [videoUrl]);

  // Reset when the video changes.
  useEffect(() => {
    setDimensions(videoDimensions.get(videoUrl) || null);
    setHasError(false);
    resumeTimeRef.current = 0;

    if (progressRef.current) {
      progressRef.current.style.width = '0%';
    }
  }, [videoUrl]);

  // If the poster is a real image, use its shape right away so the card is the right size before playback.
  useEffect(() => {
    if (!posterUrl || posterUrl.includes('#t=') || videoDimensions.has(videoUrl)) return;

    let cancelled = false;
    const image = new Image();

    image.onload = () => {
      if (cancelled || !image.naturalWidth || !image.naturalHeight) return;
      setDimensions((current) => current || { width: image.naturalWidth, height: image.naturalHeight });
    };

    image.src = posterUrl;

    return () => {
      cancelled = true;
    };
  }, [posterUrl, videoUrl]);

  // Still don't know the video's shape? Read just its header when the card is close to the screen,
  // so the card does not jump in size when it starts playing. Skipped when Data Saver is on.
  useEffect(() => {
    if (dimensions) return;

    const container = containerRef.current;
    const saveData = (navigator as any).connection?.saveData;

    if (!container || saveData || !('IntersectionObserver' in window)) return;

    let cancelled = false;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;

        observer.disconnect();

        probeVideoDimensions(videoUrl).then((measured) => {
          if (!measured || cancelled) return;
          videoDimensions.set(videoUrl, measured);
          setDimensions((current) => current || measured);
        });
      },
      { rootMargin: '800px 0px' }
    );

    observer.observe(container);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [videoUrl, dimensions]);

  const updateProgress = useCallback(() => {
    const video = videoRef.current;
    const bar = progressRef.current;
    if (!video || !bar || !video.duration) return;
    bar.style.width = `${(video.currentTime / video.duration) * 100}%`;
  }, []);

  // Save the video's real dimensions as soon as metadata is available, and pick up where we left off.
  const handleLoadedMetadata = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    if (video.videoWidth && video.videoHeight) {
      const measured = {
        width: video.videoWidth,
        height: video.videoHeight,
      };

      videoDimensions.set(videoUrl, measured);
      setDimensions(measured);
    }

    const resumeAt = resumeTimeRef.current;

    if (resumeAt > 0 && Number.isFinite(video.duration) && resumeAt < video.duration - 0.5) {
      try {
        video.currentTime = resumeAt;
      } catch {
        // Start from the beginning if seeking is not possible.
      }
    }
  }, [videoUrl]);

  // Play when the card is scrolled onto the screen, stop (and cancel the download) when it is scrolled off.
  useEffect(() => {
    mountedRef.current = true;

    const container = containerRef.current;
    if (!container) return;

    const key = keyRef.current;

    if (!('IntersectionObserver' in window)) {
      visibleRef.current = true;
      void startPlayback();

      return () => {
        mountedRef.current = false;
        visibleRef.current = false;
        stopPlayback();
      };
    }

    const play = () => {
      visibleRef.current = true;
      void startPlayback();
    };

    const stop = () => {
      visibleRef.current = false;
      stopPlayback();
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;

        const viewportHeight = entry.rootBounds?.height || window.innerHeight;
        const availableHeight = Math.max(1, Math.min(entry.boundingClientRect.height, viewportHeight));
        const cardMiddle = entry.boundingClientRect.top + entry.boundingClientRect.height / 2;

        candidates.set(key, {
          coverage: entry.isIntersecting ? entry.intersectionRect.height / availableHeight : 0,
          centerDistance: Math.abs(cardMiddle - viewportHeight / 2) / viewportHeight,
          play,
          stop,
        });

        arbitratePlayback();
      },
      {
        threshold: Array.from({ length: 21 }, (_, index) => index / 20),
      }
    );

    observer.observe(container);

    return () => {
      mountedRef.current = false;
      observer.disconnect();

      candidates.delete(key);

      if (currentWinner === key) {
        currentWinner = null;
      }

      visibleRef.current = false;
      stopPlayback();
      arbitratePlayback();
    };
  }, [startPlayback, stopPlayback]);

  // Stop when the app goes into the background, resume when it comes back and the card is still on screen.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPlayback();
      } else if (visibleRef.current) {
        void startPlayback();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [startPlayback, stopPlayback]);

  const toggleSound = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();

    setGlobalMuted(!globalMuted);
  };

  const naturalRatio = dimensions ? dimensions.width / dimensions.height : 16 / 9;
  const displayRatio = Math.max(MIN_RATIO, naturalRatio);

  return (
    <div
      ref={containerRef}
      className="relative w-full overflow-hidden bg-muted"
      style={{
        aspectRatio: String(displayRatio),
        maxHeight: MAX_VIDEO_HEIGHT,
      }}
    >
      {isLoading && !hasError && (
        <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/30 border-t-white drop-shadow-lg" />
        </div>
      )}

      {hasError && (
        <div className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm text-muted-foreground">
          This video is currently unavailable.
        </div>
      )}

      <video
        ref={videoRef}
        muted={isMuted}
        playsInline
        loop
        preload="none"
        poster={posterUrl}
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={updateProgress}
        onCanPlay={() => setIsLoading(false)}
        onPlaying={() => setIsLoading(false)}
        onWaiting={() => {
          if (visibleRef.current) setIsLoading(true);
        }}
        className={`absolute inset-0 block h-full w-full ${hasError ? 'hidden' : ''}`}
        style={{
          objectFit: 'contain',
          objectPosition: 'center',
        }}
        onError={() => {
          if (videoRef.current?.getAttribute('src')) {
            setIsLoading(false);
            setHasError(true);
          }
        }}
      />

      {!hasError && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-1 bg-white/25">
          <div ref={progressRef} className="h-full w-0 rounded-r-full bg-primary" />
        </div>
      )}

      {!hasError && (
        <button
          type="button"
          onClick={toggleSound}
          aria-label={isMuted ? 'Turn sound on for all videos' : 'Mute all videos'}
          title={isMuted ? 'Turn sound on for all videos' : 'Mute all videos'}
          className="absolute bottom-3 right-3 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white shadow-md transition-transform active:scale-90"
        >
          {isMuted ? (
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M11 5 6 9H2v6h4l5 4V5Z" />
              <path d="m17 9 5 6" />
              <path d="m22 9-5 6" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M11 5 6 9H2v6h4l5 4V5Z" />
              <path d="M15.5 8.5a5 5 0 0 1 0 7" />
              <path d="M19 5a10 10 0 0 1 0 14" />
            </svg>
          )}
        </button>
      )}
    </div>
  );
  }
