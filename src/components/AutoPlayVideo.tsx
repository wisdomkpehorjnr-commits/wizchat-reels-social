
import { useCallback, useEffect, useRef, useState } from 'react';

interface AutoPlayVideoProps {
  videoUrl: string;
  posterUrl?: string;
}

const DB_NAME = 'wizchat_watched_videos';
const DB_VERSION = 1;
const STORE_NAME = 'videos';

// Only one Home-feed video should play at a time.
let activeVideo: HTMLVideoElement | null = null;

// Avoid opening multiple database connections.
let databasePromise: Promise<IDBDatabase> | null = null;

// Avoid downloading the same video more than once simultaneously.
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
    // Playback must continue even if persistent storage is unavailable.
  }
}

async function downloadAndCacheVideo(url: string): Promise<Blob> {
  const existingRequest = pendingDownloads.get(url);

  if (existingRequest) return existingRequest;

  const download = (async () => {
    const cached = await getCachedVideo(url);

    if (cached) return cached;

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Video download failed: ${response.status}`);
    }

    const blob = await response.blob();

    if (!blob.size || !blob.type.startsWith('video/')) {
      throw new Error('The downloaded file is not a valid video');
    }

    // Store only after the complete download has succeeded.
    // No expiry or automatic LRU eviction is applied to this database.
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

        if (!mountedRef.current || !visibleRef.current || document.hidden) {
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

    if (!visibleRef.current || document.hidden) return;

    try {
      await video.play();
    } catch (error) {
      // Some browsers may reject autoplay. Do not show a play button.
      console.info('Automatic video playback was not permitted:', error);
    }
  }, [videoUrl]);

  useEffect(() => {
    mountedRef.current = true;

    const container = containerRef.current;

    if (!container || !('IntersectionObserver' in window)) {
      return () => {
        mountedRef.current = false;
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        const isVisible = !!entry?.isIntersecting && entry.intersectionRatio >= 0.6;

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

  return (
    <div
      ref={containerRef}
      className="relative mt-2 w-full overflow-hidden rounded-lg bg-muted"
    >
      {isLoading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-muted">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-primary" />
        </div>
      )}

      {hasError && (
        <div className="flex min-h-32 items-center justify-center px-4 text-center text-sm text-muted-foreground">
          This video is currently unavailable.
        </div>
      )}

      <video
        ref={videoRef}
        muted
        playsInline
        loop
        preload="none"
        poster={posterUrl}
        className={`block h-auto w-full object-contain ${hasError ? 'hidden' : ''}`}
        onError={() => {
          if (videoRef.current?.src) {
            setHasError(true);
          }
        }}
        onEnded={() => {
          const video = videoRef.current;

          if (video && visibleRef.current && !document.hidden) {
            video.currentTime = 0;
            video.play().catch(() => {});
          }
        }}
      />
    </div>
  );
}
