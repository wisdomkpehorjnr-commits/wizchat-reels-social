import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';

interface AutoPlayVideoProps {
  videoUrl: string;
  posterUrl?: string;
}

const DB_NAME = 'wizchat_watched_videos';
const DB_VERSION = 1;
const STORE_NAME = 'videos';
// Card sizing (Facebook-style): the video always fills the full card width, with no side bars.
// Tall videos are cropped to 4:5 at most, very wide ones to 1.91:1, and the card never gets taller than this.
const MIN_RATIO = 4 / 5;
const MAX_RATIO = 1.91;
const MAX_VIDEO_HEIGHT = 'min(70vh, 560px)';

let activeVideo: HTMLVideoElement | null = null;
let databasePromise: Promise<IDBDatabase> | null = null;
let globalMuted = true;

const registeredVideos = new Set<HTMLVideoElement>();
const muteListeners = new Set<(muted: boolean) => void>();
const pendingDownloads = new Map<string, Promise<Blob>>();

// Retain measured dimensions when Home remounts the video component.
const videoDimensions = new Map<string, { width: number; height: number }>();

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

  databasePromise = new Promise((resolve, reject) => {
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

async function saveCachedVideo(url: string, blob: Blob): Promise<void> {
  const database = await openVideoDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite');

    transaction.objectStore(STORE_NAME).put({
      url,
      blob,
      savedAt: Date.now(),
    });

    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist) {
      await navigator.storage.persist();
    }
  } catch {
    // Playback can continue without persistent storage.
  }
}

async function downloadAndCacheVideo(url: string): Promise<Blob> {
  const existingRequest = pendingDownloads.get(url);
  if (existingRequest) return existingRequest;

  const download = (async () => {
    try {
      const cached = await getCachedVideo(url);
      if (cached) return cached;
    } catch {
      // Try the network if the cache cannot be read.
    }

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Video download failed: ${response.status}`);
    }

    const blob = await response.blob();

    if (!blob.size) {
      throw new Error('The downloaded video is empty');
    }

    try {
      await saveCachedVideo(url, blob);
    } catch (error) {
      console.warn('Video could not be saved for offline playback:', error);
    }

    return blob;
  })();

  pendingDownloads.set(url, download);

  try {
    return await download;
  } finally {
    pendingDownloads.delete(url);
  }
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
  const loadingRef = useRef(false);
  const mountedRef = useRef(false);

  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [isMuted, setIsMuted] = useState(globalMuted);
  const [dimensions, setDimensions] = useState(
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

      if (activeVideo === video) {
        activeVideo = null;
      }
    };
  }, []);

  const stopPlayback = useCallback(() => {
    const video = videoRef.current;

    if (video) {
      video.pause();
      video.playbackRate = 1;
    }

    if (activeVideo === video) {
      activeVideo = null;
    }
  }, []);

  const startPlayback = useCallback(async () => {
    const video = videoRef.current;

    if (!video || !visibleRef.current || document.hidden) return;
    if (loadingRef.current) return;

    if (activeVideo && activeVideo !== video) {
      activeVideo.pause();
      activeVideo.playbackRate = 1;
    }

    activeVideo = video;
    video.muted = globalMuted;

    if (!objectUrlRef.current) {
      loadingRef.current = true;
      setIsLoading(true);
      setHasError(false);

      try {
        await requestPersistentStorage();

        const blob = await downloadAndCacheVideo(videoUrl);

        if (
          !mountedRef.current ||
          !visibleRef.current ||
          document.hidden ||
          activeVideo !== video
        ) {
          return;
        }

        const objectUrl = URL.createObjectURL(blob);
        objectUrlRef.current = objectUrl;

        video.src = objectUrl;
        video.load();
      } catch (error) {
        console.error('Home video loading failed:', error);

        if (mountedRef.current) {
          setHasError(true);
        }

        return;
      } finally {
        loadingRef.current = false;

        if (mountedRef.current) {
          setIsLoading(false);
        }
      }
    }

    if (!visibleRef.current || document.hidden || activeVideo !== video) {
      return;
    }

    video.muted = globalMuted;

    try {
      await video.play();
    } catch (error) {
      console.info('Automatic video playback was not permitted:', error);
    }
  }, [videoUrl]);

  // Restore the remembered dimensions for this video URL.
  useEffect(() => {
    setDimensions(videoDimensions.get(videoUrl) || null);
    setHasError(false);

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    loadingRef.current = false;

    const video = videoRef.current;

    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.muted = globalMuted;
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

  const updateProgress = useCallback(() => {
    const video = videoRef.current;
    const bar = progressRef.current;
    if (!video || !bar || !video.duration) return;
    bar.style.width = `${(video.currentTime / video.duration) * 100}%`;
  }, []);

  // Save the video's real dimensions as soon as metadata is available.
  const rememberVideoDimensions = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const measured = {
      width: video.videoWidth,
      height: video.videoHeight,
    };

    videoDimensions.set(videoUrl, measured);
    setDimensions(measured);
  }, [videoUrl]);

  // Only download when the card is actually being watched.
  useEffect(() => {
    mountedRef.current = true;

    const container = containerRef.current;
    if (!container) return;

    if (!('IntersectionObserver' in window)) {
      visibleRef.current = true;
      void startPlayback();

      return () => {
        mountedRef.current = false;
        visibleRef.current = false;
        stopPlayback();

        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = null;
        }
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];

        const isVisible =
          !!entry?.isIntersecting && entry.intersectionRatio >= 0.6;

        visibleRef.current = isVisible;

        if (isVisible) {
          void startPlayback();
        } else {
          stopPlayback();
        }
      },
      {
        threshold: [0, 0.6, 0.85],
      }
    );

    observer.observe(container);

    return () => {
      mountedRef.current = false;
      visibleRef.current = false;
      observer.disconnect();
      stopPlayback();

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [startPlayback, stopPlayback]);

  // Pause playback when the app goes into the background.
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
  const displayRatio = Math.min(MAX_RATIO, Math.max(MIN_RATIO, naturalRatio));

  return (
    <div
      ref={containerRef}
      className="relative w-full overflow-hidden bg-muted"
      style={{
        aspectRatio: String(displayRatio),
        maxHeight: MAX_VIDEO_HEIGHT,
      }}
    >
      {isLoading && (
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
        onLoadedMetadata={rememberVideoDimensions}
        onTimeUpdate={updateProgress}
        className={`absolute inset-0 block h-full w-full ${hasError ? 'hidden' : ''}`}
        style={{
          objectFit: 'cover',
          objectPosition: 'center',
        }}
        onError={() => {
          if (videoRef.current?.src) {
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
