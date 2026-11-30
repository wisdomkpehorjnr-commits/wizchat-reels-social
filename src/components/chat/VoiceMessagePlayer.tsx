
import {
  useState,
  useRef,
  useEffect,
  useMemo,
  type MouseEvent,
  type KeyboardEvent,
} from 'react';
import { Play, Pause, Mic } from 'lucide-react';

interface VoiceMessagePlayerProps {
  audioUrl: string;
  duration: number;
  isOwn: boolean;
  fileName?: string;
  userAvatar?: string;
  userName?: string;
}

const VoiceMessagePlayer = ({
  audioUrl,
  duration,
  isOwn,
  userAvatar,
  userName,
}: VoiceMessagePlayerProps) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveformRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(duration || 0);
  const [rate, setRate] = useState(1);

  // Consistent waveform pattern for each voice message.
  const bars = useMemo(() => {
    let seed = 0;

    for (let i = 0; i < audioUrl.length; i++) {
      seed = ((seed << 5) - seed + audioUrl.charCodeAt(i)) | 0;
    }

    return Array.from({ length: 34 }, (_, i) => {
      const value =
        Math.abs(
          Math.sin(seed + i * 1.73) * 0.65 +
          Math.cos(seed + i * 0.91) * 0.35
        );

      return Math.max(0.18, Math.min(1, value));
    });
  }, [audioUrl]);

  const effectiveDuration = audioDuration || duration || 0;

  const progress =
    effectiveDuration > 0
      ? Math.min(100, (currentTime / effectiveDuration) * 100)
      : 0;

  const formatTime = (seconds: number) => {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';

    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = Math.floor(seconds % 60);

    return `${minutes}:${String(remainingSeconds).padStart(2, '0')}`;
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const updateTime = () => setCurrentTime(audio.currentTime);

    const updateDuration = () => {
      if (Number.isFinite(audio.duration)) {
        setAudioDuration(audio.duration);
      }
    };

    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);

    audio.addEventListener('timeupdate', updateTime);
    audio.addEventListener('loadedmetadata', updateDuration);
    audio.addEventListener('durationchange', updateDuration);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);

    if (audio.readyState >= 1 && Number.isFinite(audio.duration)) {
      setAudioDuration(audio.duration);
    }

    return () => {
      audio.removeEventListener('timeupdate', updateTime);
      audio.removeEventListener('loadedmetadata', updateDuration);
      audio.removeEventListener('durationchange', updateDuration);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
    };
  }, [audioUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }, [rate]);

  useEffect(() => {
    setCurrentTime(0);
    setAudioDuration(duration || 0);
    setIsPlaying(false);

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }, [audioUrl, duration]);

  const togglePlayback = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();

    const audio = audioRef.current;
    if (!audio) return;

    if (audio.paused) {
      try {
        await audio.play();
      } catch (error) {
        console.error('Voice message playback failed:', error);
        setIsPlaying(false);
      }
    } else {
      audio.pause();
    }
  };

  const seekToPosition = (clientX: number) => {
    const audio = audioRef.current;
    const waveform = waveformRef.current;

    if (!audio || !waveform) return;

    const rect = waveform.getBoundingClientRect();
    const position = Math.max(
      0,
      Math.min(1, (clientX - rect.left) / rect.width)
    );

    const totalDuration = audio.duration || effectiveDuration;

    if (totalDuration > 0) {
      audio.currentTime = position * totalDuration;
      setCurrentTime(audio.currentTime);
    }
  };

  const handleWaveformClick = (event: MouseEvent<HTMLDivElement>) => {
    event.stopPropagation();
    seekToPosition(event.clientX);
  };

  const handleWaveformKeyDown = (
    event: KeyboardEvent<HTMLDivElement>
  ) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;

    event.preventDefault();
    event.stopPropagation();

    const audio = audioRef.current;
    if (!audio) return;

    const step = 3;
    const nextTime =
      audio.currentTime + (event.key === 'ArrowRight' ? step : -step);

    audio.currentTime = Math.max(
      0,
      Math.min(audio.duration || effectiveDuration, nextTime)
    );

    setCurrentTime(audio.currentTime);
  };

  const cyclePlaybackRate = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();

    setRate(current =>
      current === 1 ? 1.5 : current === 1.5 ? 2 : 1
    );
  };

  const ownStyles = isOwn
    ? {
        playButton:
          'bg-white/20 text-white border border-white/20 hover:bg-white/30',
        activeBar: 'bg-white',
        inactiveBar: 'bg-white/35',
        time: 'text-white/75',
        speed:
          'bg-white/15 text-white hover:bg-white/25 border border-white/10',
        mic: 'bg-white/20 text-white',
      }
    : {
        playButton:
          'bg-primary text-primary-foreground hover:opacity-90',
        activeBar: 'bg-primary',
        inactiveBar: 'bg-muted-foreground/35',
        time: 'text-muted-foreground',
        speed:
          'bg-muted text-foreground hover:bg-muted/70 border border-border/50',
        mic: 'bg-primary/10 text-primary',
      };

  return (
    <div
      className="flex items-center gap-2.5 w-[230px] max-w-[65vw] min-w-0 py-1"
      onClick={event => event.stopPropagation()}
    >
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="metadata"
        className="hidden"
      />

      {/* Play / pause */}
      <button
        type="button"
        onClick={togglePlayback}
        aria-label={isPlaying ? 'Pause voice message' : 'Play voice message'}
        className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition-all duration-200 active:scale-90 ${ownStyles.playButton}`}
      >
        {isPlaying ? (
          <Pause className="w-[18px] h-[18px]" fill="currentColor" />
        ) : (
          <Play
            className="w-[18px] h-[18px] ml-0.5"
            fill="currentColor"
          />
        )}
      </button>

      {/* Waveform and timing */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5">
        <div
          ref={waveformRef}
          role="slider"
          aria-label="Voice message playback position"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={handleWaveformClick}
          onKeyDown={handleWaveformKeyDown}
          className="h-8 flex items-center gap-[2px] cursor-pointer touch-manipulation outline-none"
        >
          {bars.map((height, index) => {
            const barPosition = ((index + 0.5) / bars.length) * 100;
            const isActive = barPosition <= progress;

            return (
              <span
                key={index}
                className={`flex-1 min-w-[2px] rounded-full transition-colors duration-150 ${
                  isActive
                    ? ownStyles.activeBar
                    : ownStyles.inactiveBar
                }`}
                style={{
                  height: `${Math.max(4, height * 29)}px`,
                }}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between">
          <span className={`text-[11px] font-medium tabular-nums ${ownStyles.time}`}>
            {formatTime(isPlaying ? currentTime : effectiveDuration)}
          </span>

          <span className={`text-[10px] tabular-nums ${ownStyles.time}`}>
            {isPlaying && effectiveDuration > 0
              ? `-${formatTime(Math.max(0, effectiveDuration - currentTime))}`
              : 'Voice message'}
          </span>
        </div>
      </div>

      {/* Playback speed */}
      <button
        type="button"
        onClick={cyclePlaybackRate}
        aria-label={`Playback speed ${rate} times. Change speed`}
        className={`h-7 min-w-[34px] px-1.5 rounded-full flex items-center justify-center text-[10px] font-bold flex-shrink-0 transition-colors ${ownStyles.speed}`}
      >
        {rate}x
      </button>

      {/* Incoming sender indicator */}
      {!isOwn && (
        <div className="relative w-8 h-8 rounded-full overflow-hidden flex-shrink-0">
          {userAvatar ? (
            <img
              src={userAvatar}
              alt={userName || 'Sender'}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-muted flex items-center justify-center text-xs font-semibold">
              {userName?.charAt(0) || '?'}
            </div>
          )}

          <span className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full flex items-center justify-center ${ownStyles.mic}`}>
            <Mic className="w-2.5 h-2.5" />
          </span>
        </div>
      )}
    </div>
  );
};

export default VoiceMessagePlayer;
