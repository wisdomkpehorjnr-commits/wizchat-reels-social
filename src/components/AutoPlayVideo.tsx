
import { useCallback, useEffect, useRef, useState } from 'react';

interface AutoPlayVideoProps {
  videoUrl: string;
  posterUrl?: string;
}

const DB_NAME = 'wizchat_watched_videos';
const DB_VERSION = 1;
const STORE_NAME = 'videos';

let activeVideo: HTMLVideoElement | null = null;
let databasePromise: Promise<IDBDatabase> | null = null;

const pendingDownloads = new Map<string, Promise<Blob>>();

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
    // Playback should continue if persistent storage is unavailable.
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
      // Continue with a network download if IndexedDB is unavailable.
    }

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Video download failed: ${response.status}`);
    }

    const blob = await response.blob();

    // Some servers return application/octet-stream for valid videos.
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
  const objectUrlRef = useRef<string | null>(null);
  const visibleRef = useRef(false);
  const loadingRef = useRef(false);
  const mountedRef = useRef(true);

  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [isMuted, setIsMuted] = useState(true);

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

    if (!objectUrlRef.current) {
      loadingRef.current = true;
      setIsLoading(true);
      setHasError(false);

      try {
        await requestPersistentStorage();

        const blob = await downloadAndCacheVideo(videoUrl);

        // Do not attach a downloaded video if this card is no longer active.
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

        if (mountedRef.current) setHasError(true);
        return;
      } finally {
        loadingRef.current = false;

        if (mountedRef.current) setIsLoading(false);
      }
    }

    if (
      !visibleRef.current ||
      document.hidden ||
      activeVideo !== video
    ) {
      return;
    }

    try {
      await video.play();
    } catch (error) {
      console.info('Automatic video playback was not permitted:', error);
    }
  }, [videoUrl]);

  // Keep the actual video element synchronized with the sound button.
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
    }
  }, [isMuted]);

  // Reset the player when the video URL changes.
  useEffect(() => {
    setHasError(false);
    setIsMuted(true);

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    loadingRef.current = false;

    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.removeAttribute('src');
      videoRef.current.load();
    }
  }, [videoUrl]);

  useEffect(() => {
    mountedRef.current = true;

    const container = containerRef.current;

    if (!container) return;

    if (!('IntersectionObserver' in window)) {
      visibleRef.current = true;
      startPlayback();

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
          startPlayback();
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

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPlayback();
      } else if (visibleRef.current) {
        startPlayback();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [startPlayback, stopPlayback]);

  const toggleSound = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();

    const video = videoRef.current;
    if (!video) return;

    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);

    if (!nextMuted && video.paused && visibleRef.current) {
      video.play().catch(() => {});
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative mt-2 flex w-full items-center justify-center overflow-hidden rounded-lg bg-black"
      style={{ maxHeight: '68vh' }}
    >
      {isLoading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/30 border-t-white" />
        </div>
      )}

      {hasError && (
        <div className="flex min-h-32 w-full items-center justify-center px-4 text-center text-sm text-white/75">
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
        className={`block h-auto w-full object-contain ${hasError ? 'hidden' : ''}`}
        style={{
          maxHeight: '68vh',
          objectFit: 'contain',
        }}
        onError={() => {
          if (videoRef.current?.src) {
            setHasError(true);
          }
        }}
      />

      {!hasError && (
        <button
          type="button"
          onClick={toggleSound}
          aria-label={isMuted ? 'Turn sound on' : 'Mute video'}
          title={isMuted ? 'Turn sound on' : 'Mute video'}
          className="absolute bottom-3 right-3 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white shadow-md backdrop-blur-sm transition-transform active:scale-90"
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
