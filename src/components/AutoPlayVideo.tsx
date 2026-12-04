import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';

interface AutoPlayVideoProps {
  videoUrl: string;
  posterUrl?: string;
}

type Dimensions = { width: number; height: number };

const DB_NAME = 'wizchat_watched_videos';
const DB_VERSION = 2;
const STORE_NAME = 'videos';
const PREVIEW_STORE_NAME = 'previews';

const MIN_RATIO = 9 / 16;

const PLAY_AT = 0.5;
const STOP_BELOW = 0.2;
const SWITCH_MARGIN = 0.15;

type Candidate = {
  element: HTMLElement;
  coverage: number;
  centerDistance: number;
  play: () => void;
  stop: () => void;
};

const candidates = new Map<object, Candidate>();
let currentWinner: object | null = null;
let playbackFrame = 0;
let playbackTrackerCount = 0;

// Track every feed video during real scrolling, not only when IntersectionObserver
// happens to cross one of its thresholds.
function refreshPlaybackCandidates() {
  if (playbackFrame) return;

  playbackFrame = window.requestAnimationFrame(() => {
    playbackFrame = 0;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;

    for (const candidate of candidates.values()) {
      const rect = candidate.element.getBoundingClientRect();
      const visibleTop = Math.max(0, rect.top);
      const visibleBottom = Math.min(viewportHeight, rect.bottom);
      const visibleHeight = Math.max(0, visibleBottom - visibleTop);
      const availableHeight = Math.max(1, Math.min(rect.height, viewportHeight));
      const middle = rect.top + rect.height / 2;

      candidate.coverage = visibleHeight / availableHeight;
      candidate.centerDistance = Math.abs(middle - viewportHeight / 2) / viewportHeight;
    }

    arbitratePlayback();
  });
}

function attachPlaybackTracker() {
  playbackTrackerCount += 1;

  if (playbackTrackerCount === 1) {
    window.addEventListener('scroll', refreshPlaybackCandidates, { passive: true, capture: true });
    window.addEventListener('resize', refreshPlaybackCandidates, { passive: true });
    window.addEventListener('orientationchange', refreshPlaybackCandidates, { passive: true });
    window.visualViewport?.addEventListener('scroll', refreshPlaybackCandidates, { passive: true });
    window.visualViewport?.addEventListener('resize', refreshPlaybackCandidates, { passive: true });
  }

  refreshPlaybackCandidates();

  return () => {
    playbackTrackerCount = Math.max(0, playbackTrackerCount - 1);
    if (playbackTrackerCount === 0) {
      window.removeEventListener('scroll', refreshPlaybackCandidates, true);
      window.removeEventListener('resize', refreshPlaybackCandidates);
      window.removeEventListener('orientationchange', refreshPlaybackCandidates);
      window.visualViewport?.removeEventListener('scroll', refreshPlaybackCandidates);
      window.visualViewport?.removeEventListener('resize', refreshPlaybackCandidates);

      if (playbackFrame) {
        window.cancelAnimationFrame(playbackFrame);
        playbackFrame = 0;
      }
    }
  };
}

const videoDimensions = new Map<string, Dimensions>();
const dimensionProbes = new Map<string, Promise<Dimensions | null>>();

// Cache for generated preview frames (persisted across component instances)
const previewCache = new Map<string, string>();

let databasePromise: Promise<IDBDatabase> | null = null;
let globalMuted = true;

const registeredVideos = new Set<HTMLVideoElement>();
const muteListeners = new Set<(muted: boolean) => void>();

function arbitratePlayback() {
  let best: object | null = null;
  let bestScore = -Infinity;

  for (const [key, candidate] of Array.from(candidates.entries())) {
    const isWinner = key === currentWinner;

    if (candidate.coverage < (isWinner ? STOP_BELOW : PLAY_AT)) continue;

    const score =
      candidate.coverage * 1.5 -
      candidate.centerDistance * 1.25 +
      (isWinner ? SWITCH_MARGIN : 0);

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

      // Keep lightweight preview frames separately from watched video files.
      if (!database.objectStoreNames.contains(PREVIEW_STORE_NAME)) {
        database.createObjectStore(PREVIEW_STORE_NAME, { keyPath: 'url' });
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

async function getCachedPreview(url: string): Promise<string | null> {
  const database = await openVideoDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(PREVIEW_STORE_NAME, 'readonly');
    const request = transaction.objectStore(PREVIEW_STORE_NAME).get(url);

    request.onsuccess = () => {
      resolve(typeof request.result?.dataUrl === 'string' ? request.result.dataUrl : null);
    };

    request.onerror = () => reject(request.error);
  });
}

async function saveCachedPreview(url: string, dataUrl: string): Promise<void> {
  const database = await openVideoDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(PREVIEW_STORE_NAME, 'readwrite');

    transaction.objectStore(PREVIEW_STORE_NAME).put({
      url,
      dataUrl,
      savedAt: Date.now(),
    });

    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

// Generate a preview frame from a video blob or URL
async function generatePreviewFrame(source: string | Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    let finished = false;
    let objectUrl: string | null = null;

    const finish = (result: string | null) => {
      if (finished) return;
      finished = true;

      window.clearTimeout(timer);
      video.pause();
      video.removeAttribute('src');
      video.load();

      if (objectUrl) URL.revokeObjectURL(objectUrl);

      resolve(result);
    };

    const captureFrame = () => {
      if (!video.videoWidth || !video.videoHeight) {
        finish(null);
        return;
      }

      try {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 640 / video.videoWidth, 640 / video.videoHeight);

        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);

        const context = canvas.getContext('2d');

        if (!context) {
          finish(null);
          return;
        }

        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        finish(canvas.toDataURL('image/jpeg', 0.82));
      } catch {
        finish(null);
      }
    };

    const timer = window.setTimeout(() => finish(null), 8000);

    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    if (typeof source === 'string') {
      video.crossOrigin = 'anonymous';
      video.src = source;
    } else {
      objectUrl = URL.createObjectURL(source);
      video.src = objectUrl;
    }

    video.onloadedmetadata = () => {
      const targetTime = video.duration > 0.2 ? 0.1 : 0;
      video.currentTime = targetTime;
    };

    video.onseeked = captureFrame;
    video.onerror = () => finish(null);
  });
}

// Get or create a preview for the video URL
async function getVideoPreview(
  videoUrl: string,
  cachedBlob?: Blob | null
): Promise<string | null> {
  const memoryCached = previewCache.get(videoUrl);
  if (memoryCached) return memoryCached;

  try {
    const storedPreview = await getCachedPreview(videoUrl);

    if (storedPreview) {
      previewCache.set(videoUrl, storedPreview);
      return storedPreview;
    }
  } catch {
    // Continue; preview storage may be unavailable on some browsers.
  }

  let preview: string | null = null;

  if (cachedBlob) {
    preview = await generatePreviewFrame(cachedBlob);
  } else if (navigator.onLine) {
    try {
      const response = await fetch(videoUrl, {
        headers: { Range: 'bytes=0-262143' },
      });

      if (response.status === 206) {
        const blob = await response.blob();

        if (blob.size > 0) {
          preview = await generatePreviewFrame(blob);
        }
      } else {
        // Do not consume a full video response just to create a thumbnail.
        await response.body?.cancel();
      }
    } catch {
      // The direct URL attempt below is the fallback.
    }

    if (!preview) {
      preview = await generatePreviewFrame(videoUrl);
    }
  }

  if (preview) {
    previewCache.set(videoUrl, preview);

    try {
      await saveCachedPreview(videoUrl, preview);
    } catch {
      // Keep the in-memory preview even if persistent storage is unavailable.
    }
  }

  return preview;
}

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
  const downloadAbortRef = useRef<AbortController | null>(null);

  const visibleRef = useRef(false);
  const mountedRef = useRef(false);
  const sourceReadyRef = useRef(false);
  const tokenRef = useRef(0);
  const keyRef = useRef<object>({});
  const resumeTimeRef = useRef(0);
  const hasDownloadedRef = useRef(false);

  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [isMuted, setIsMuted] = useState(globalMuted);

  const [previewUrl, setPreviewUrl] = useState<string | null>(() => {
    if (posterUrl && !posterUrl.includes('#t=')) return posterUrl;
    return previewCache.get(videoUrl) || null;
  });

  const [dimensions, setDimensions] = useState<Dimensions | null>(
    videoDimensions.get(videoUrl) || null
  );

  // Register for global mute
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

  // Load previews shortly before posts enter the screen.
  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    const actualPoster = posterUrl && !posterUrl.includes('#t=') ? posterUrl : null;

    if (actualPoster) {
      setPreviewUrl(actualPoster);
      return;
    }

    const loadPreview = async () => {
      const cached = previewCache.get(videoUrl);

      if (cached) {
        if (!cancelled) setPreviewUrl(cached);
        return;
      }

      try {
        const storedPreview = await getCachedPreview(videoUrl);

        if (cancelled) return;

        if (storedPreview) {
          previewCache.set(videoUrl, storedPreview);
          setPreviewUrl(storedPreview);
          return;
        }
      } catch {
        // Continue to the watched-video cache / online preview path.
      }

      try {
        const cachedBlob = await getCachedVideo(videoUrl);

        if (cancelled) return;

        if (cachedBlob) {
          hasDownloadedRef.current = true;
          const preview = await getVideoPreview(videoUrl, cachedBlob);

          if (!cancelled && preview) {
            setPreviewUrl(preview);
          }

          return;
        }
      } catch {
        // Ignore IndexedDB errors and try the online preview path.
      }

      if (navigator.onLine) {
        const preview = await getVideoPreview(videoUrl);

        if (!cancelled && preview) {
          setPreviewUrl(preview);
        }
      }
    };

    if (!container || !('IntersectionObserver' in window)) {
      void loadPreview();

      return () => {
        cancelled = true;
      };
    }

    const previewObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          previewObserver.disconnect();
          void loadPreview();
        }
      },
      { rootMargin: '1000px 0px' }
    );

    previewObserver.observe(container);

    return () => {
      cancelled = true;
      previewObserver.disconnect();
    };
  }, [videoUrl, posterUrl]);

  // Capture the current frame as a preview when stopping.
  const captureCurrentFrame = useCallback(() => {
    const video = videoRef.current;

    if (!video || !video.videoWidth || !video.videoHeight) return;

    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 640 / video.videoWidth, 640 / video.videoHeight);

      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);

      const context = canvas.getContext('2d');
      if (!context) return;

      context.drawImage(video, 0, 0, canvas.width, canvas.height);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);

      previewCache.set(videoUrl, dataUrl);
      setPreviewUrl(dataUrl);
      void saveCachedPreview(videoUrl, dataUrl).catch(() => {});
    } catch {
      // Canvas capture failed (CORS), keep existing preview.
    }
  }, [videoUrl]);

  const stopPlayback = useCallback(() => {
    tokenRef.current += 1;

    downloadAbortRef.current?.abort();
    downloadAbortRef.current = null;

    const video = videoRef.current;

    if (video) {
      if (sourceReadyRef.current && video.currentTime > 0 && !video.paused) {
        captureCurrentFrame();
        resumeTimeRef.current = video.currentTime;
      }

      video.pause();
      video.playbackRate = 1;

      if (video.getAttribute('src') && video.currentTime === 0) {
        video.removeAttribute('src');
        video.load();
        sourceReadyRef.current = false;

        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = null;
        }
      }
    }

    if (mountedRef.current) {
      setIsLoading(false);
      setHasStarted(false);
    }
  }, [captureCurrentFrame]);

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
        let cached = await getCachedVideo(videoUrl);

        if (token !== tokenRef.current || !visibleRef.current || document.hidden) {
          return;
        }

        // Download and save only when someone actually watches the video.
        if (!cached && !hasDownloadedRef.current) {
          const controller = new AbortController();
          downloadAbortRef.current = controller;

          try {
            const response = await fetch(videoUrl, {
              signal: controller.signal,
              mode: 'cors',
            });

            if (!response.ok) {
              throw new Error(`Video download failed: ${response.status}`);
            }

            const downloadedBlob = await response.blob();

            if (
              token !== tokenRef.current ||
              !visibleRef.current ||
              document.hidden
            ) {
              return;
            }

            cached = downloadedBlob;
            hasDownloadedRef.current = true;

            try {
              await saveCachedVideo(videoUrl, downloadedBlob);
            } catch (cacheError) {
              console.warn('Could not save video for offline playback:', cacheError);
            }
          } finally {
            if (downloadAbortRef.current === controller) {
              downloadAbortRef.current = null;
            }
          }
        }

        if (
          token !== tokenRef.current ||
          !visibleRef.current ||
          document.hidden
        ) {
          return;
        }

        if (cached) {
          createdObjectUrl = URL.createObjectURL(cached);
          source = createdObjectUrl;
        }
      } catch (error) {
        if (token !== tokenRef.current || !visibleRef.current || document.hidden) {
          return;
        }

        console.warn('Using direct video streaming:', error);
        source = videoUrl;
      }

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

      // Prevent a pending play() promise from restarting a video after scrolling away.
      if (token !== tokenRef.current || !visibleRef.current || document.hidden) {
        video.pause();
      }
    } catch (error) {
      console.info('Automatic video playback did not start:', error);
    }
  }, [videoUrl]);

  // Reset safely when the video URL changes.
  useEffect(() => {
    setDimensions(videoDimensions.get(videoUrl) || null);
    setHasError(false);
    setHasStarted(false);
    resumeTimeRef.current = 0;
    hasDownloadedRef.current = false;
    sourceReadyRef.current = false;

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    const video = videoRef.current;

    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }

    if (progressRef.current) {
      progressRef.current.style.width = '0%';
    }
  }, [videoUrl]);

  // Probe dimensions before the video reaches the screen.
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

    if (
      resumeAt > 0 &&
      Number.isFinite(video.duration) &&
      resumeAt < video.duration - 0.5
    ) {
      try {
        video.currentTime = resumeAt;
      } catch {
        // Start from the beginning if seeking is unavailable.
      }
    }
  }, [videoUrl]);

  // Scroll-aware autoplay: only the most visible video near the viewport centre
  // plays. It pauses when it scrolls out, and the next eligible video takes over.
  useEffect(() => {
    mountedRef.current = true;

    const container = containerRef.current;
    if (!container) return;

    const key = keyRef.current;
    const detachPlaybackTracker = attachPlaybackTracker();

    const play = () => {
      visibleRef.current = true;
      void startPlayback();
    };

    const stop = () => {
      visibleRef.current = false;
      stopPlayback();
    };

    candidates.set(key, {
      element: container,
      coverage: 0,
      centerDistance: 1,
      play,
      stop,
    });

    const observer = 'IntersectionObserver' in window
      ? new IntersectionObserver(() => refreshPlaybackCandidates(), {
          threshold: [0, 0.2, 0.5, 0.75, 1],
        })
      : null;

    observer?.observe(container);
    refreshPlaybackCandidates();

    return () => {
      mountedRef.current = false;
      observer?.disconnect();
      candidates.delete(key);

      if (currentWinner === key) {
        currentWinner = null;
      }

      stop();
      detachPlaybackTracker();
      refreshPlaybackCandidates();
    };
  }, [startPlayback, stopPlayback]);

  // Release downloads and temporary object URLs when the component is removed.
  useEffect(() => {
    return () => {
      downloadAbortRef.current?.abort();

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  // Pause videos while the app is hidden.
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

  const naturalRatio = dimensions
    ? dimensions.width / dimensions.height
    : 16 / 9;

  const displayRatio = Math.max(MIN_RATIO, naturalRatio);

  return (
    <div
      ref={containerRef}
      className="relative block w-full min-w-0 self-stretch overflow-hidden bg-black"
      style={{
        width: '100%',
        aspectRatio: String(displayRatio),
        height: 'auto',
        maxHeight: 'none',
      }}
    >
      {/* Always-visible video preview */}
      {previewUrl && (
        <img
          src={previewUrl}
          alt="Video preview"
          loading="eager"
          decoding="async"
          className="absolute inset-0 z-[1] h-full w-full object-cover object-center"
          style={{
            width: '100%',
            height: '100%',
            opacity: hasStarted ? 0 : 1,
          }}
        />
      )}

      {/* Loading spinner */}
      {isLoading && !hasError && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/30 border-t-white drop-shadow-lg" />
        </div>
      )}

      {/* Video fills the entire media area */}
      <video
        ref={videoRef}
        muted={isMuted}
        playsInline
        loop
        preload="none"
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={updateProgress}
        onCanPlay={() => setIsLoading(false)}
        onPlaying={() => {
          setIsLoading(false);
          setHasStarted(true);
        }}
        onWaiting={() => {
          if (visibleRef.current) setIsLoading(true);
        }}
        className={`absolute inset-0 block h-full w-full ${
          hasError ? 'hidden' : ''
        }`}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'center',
        }}
        onError={() => {
          if (videoRef.current?.getAttribute('src')) {
            setIsLoading(false);
            setHasError(true);
            setHasStarted(false);
          }
        }}
      />

      {/* Progress bar */}
      {!hasError && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-1 bg-white/25">
          <div
            ref={progressRef}
            className="h-full w-0 rounded-r-full bg-primary"
          />
        </div>
      )}

      {/* Mute button */}
      {!hasError && (
        <button
          type="button"
          onClick={toggleSound}
          aria-label={
            isMuted ? 'Turn sound on for all videos' : 'Mute all videos'
          }
          title={
            isMuted ? 'Turn sound on for all videos' : 'Mute all videos'
          }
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
