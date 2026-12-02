import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Pause, Square, Volume2, RotateCcw, FileText, Loader2, Sparkles, Info } from 'lucide-react';
import { Button, IconButton } from './Button';
import { useAuditoryOrientation } from '../../features/accessibility/AuditoryOrientationContext';
import { api } from '../../services/api';

function resolveWebSpeechLang(language) {
  if (language === 'kn') return 'kn-IN';
  if (language === 'hi') return 'hi-IN';
  return 'en-US';
}

function splitSpeechChunks(rawText, maxLen = 3500) {
  const clean = String(rawText || '').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks = [];
  let remaining = clean;
  while (remaining.length > maxLen) {
    const slice = remaining.slice(0, maxLen);
    const cut = Math.max(
      slice.lastIndexOf('. '),
      slice.lastIndexOf('? '),
      slice.lastIndexOf('! '),
      slice.lastIndexOf('\n')
    );
    const splitAt = cut > maxLen * 0.4 ? cut + 1 : slice.lastIndexOf(' ');
    const safeSplit = splitAt > 0 ? splitAt : maxLen;
    chunks.push(remaining.slice(0, safeSplit).trim());
    remaining = remaining.slice(safeSplit).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks.filter(Boolean);
}

export function AudioPlayer({
  audioUrl,
  transcript,
  title = 'Audio Narrative',
  voiceName = 'Neural Audio',
  language = 'en',
  voiceId = null
}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [rate, setRate] = useState(1.0);
  const [showTranscript, setShowTranscript] = useState(true);
  const [activeAudioUrl, setActiveAudioUrl] = useState(audioUrl || null);
  const [currentVoiceName, setCurrentVoiceName] = useState(voiceName);
  const [infoMessage, setInfoMessage] = useState(null);
  const [chunkProgress, setChunkProgress] = useState({ index: 0, total: 1 });

  const audioRef = useRef(null);
  const utteranceRef = useRef(null);
  const abortControllerRef = useRef(null);
  const playSeqRef = useRef(0);
  const playPauseRef = useRef(null);
  const chunksRef = useRef([]);
  const chunkIndexRef = useRef(0);
  const chunkUrlsRef = useRef({});
  const playChunkRef = useRef(null);
  const { announce, stopCurrentAudio } = useAuditoryOrientation();

  const stopPlayback = useCallback(() => {
    playSeqRef.current++;
    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch {}
      abortControllerRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {}
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    setIsPlaying(false);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    stopPlayback();
    chunksRef.current = splitSpeechChunks(transcript);
    chunkIndexRef.current = 0;
    chunkUrlsRef.current = audioUrl ? { 0: audioUrl } : {};
    setActiveAudioUrl(audioUrl || null);
    setCurrentVoiceName(voiceName);
    setInfoMessage(null);
    setChunkProgress({ index: 0, total: Math.max(1, chunksRef.current.length) });
  }, [transcript, language, voiceId, audioUrl, voiceName, stopPlayback]);

  useEffect(() => {
    return () => {
      stopPlayback();
    };
  }, [stopPlayback]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }, [rate]);

  const fallbackToWebSpeechFrom = useCallback((startIdx, seqToken) => {
    if (seqToken !== undefined && seqToken !== playSeqRef.current) return;
    const chunks = chunksRef.current.length > 0 ? chunksRef.current : splitSpeechChunks(transcript);
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || chunks.length === 0) {
      setIsPlaying(false);
      announce('Speech synthesis unavailable.', 'assertive');
      return;
    }

    const speakIdx = (idx) => {
      if (seqToken !== playSeqRef.current) return;
      if (idx >= chunks.length) {
        setIsPlaying(false);
        chunkIndexRef.current = 0;
        announce('Audio playback completed.', 'polite');
        return;
      }
      chunkIndexRef.current = idx;
      setChunkProgress({ index: idx, total: chunks.length });
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(chunks[idx]);
      utterance.rate = rate;
      utterance.lang = resolveWebSpeechLang(language);
      utterance.onend = () => {
        if (seqToken === playSeqRef.current) {
          speakIdx(idx + 1);
        }
      };
      utterance.onerror = () => {
        if (seqToken === playSeqRef.current) {
          setIsPlaying(false);
        }
      };
      utteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    };

    setIsPlaying(true);
    announce('Playing through device speech synthesizer.', 'polite', false);
    speakIdx(startIdx || 0);
  }, [transcript, rate, language, announce]);

  const playChunkAt = useCallback(async (idx, mySeq) => {
    const chunks = chunksRef.current.length > 0 ? chunksRef.current : splitSpeechChunks(transcript);
    if (chunks.length === 0 || mySeq !== playSeqRef.current) return;
    if (idx >= chunks.length) {
      chunkIndexRef.current = 0;
      setChunkProgress({ index: 0, total: chunks.length });
      setIsPlaying(false);
      announce('Audio playback completed.', 'polite');
      return;
    }

    chunkIndexRef.current = idx;
    setChunkProgress({ index: idx, total: chunks.length });

    const cachedUrl = chunkUrlsRef.current[idx];
    if (cachedUrl && audioRef.current) {
      try {
        setActiveAudioUrl(cachedUrl);
        audioRef.current.src = cachedUrl;
        audioRef.current.playbackRate = rate;
        await audioRef.current.play();
        if (mySeq !== playSeqRef.current) return;
        setIsPlaying(true);
        setIsLoading(false);
        return;
      } catch {
        if (mySeq !== playSeqRef.current) return;
      }
    }

    setIsLoading(true);
    setInfoMessage(null);
    if (idx === 0) {
      announce('Generating neural speech narration...', 'polite', false);
    }

    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch {}
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await api.synthesizeTTS(chunks[idx], language, voiceId, {
        signal: controller.signal,
        speed: rate
      });

      if (mySeq !== playSeqRef.current) return;

      if (res && res.audio_url && !res.use_browser_fallback) {
        chunkUrlsRef.current[idx] = res.audio_url;
        setActiveAudioUrl(res.audio_url);
        setCurrentVoiceName(
          res.voice_name ||
            (language === 'kn'
              ? 'Microsoft Neural (Sapna - Kannada)'
              : language === 'hi'
                ? 'Microsoft Neural (Swara - Hindi)'
                : 'Microsoft Neural (Prabhat - Indian English)')
        );
        setIsLoading(false);
        setIsPlaying(true);

        if (audioRef.current) {
          audioRef.current.src = res.audio_url;
          audioRef.current.playbackRate = rate;
          audioRef.current.play().catch(() => {
            if (mySeq === playSeqRef.current) {
              setIsPlaying(false);
              fallbackToWebSpeechFrom(idx, mySeq);
            }
          });
        }
        return;
      }

      setCurrentVoiceName(res?.voice_name || 'Browser Web Speech Fallback');
      if (res?.error_detail) setInfoMessage(res.error_detail);
      setIsLoading(false);
      fallbackToWebSpeechFrom(idx, mySeq);
    } catch (err) {
      if (mySeq !== playSeqRef.current || err?.name === 'AbortError') return;
      setInfoMessage('Backend audio unreachable; using device Web Speech engine.');
      setIsLoading(false);
      fallbackToWebSpeechFrom(idx, mySeq);
    }
  }, [transcript, rate, language, voiceId, announce, fallbackToWebSpeechFrom]);

  useEffect(() => {
    playChunkRef.current = playChunkAt;
  }, [playChunkAt]);

  const startPlayback = useCallback(() => {
    stopCurrentAudio();
    const mySeq = ++playSeqRef.current;
    playChunkAt(chunkIndexRef.current || 0, mySeq);
  }, [stopCurrentAudio, playChunkAt]);

  const handlePlayPause = useCallback(() => {
    if (isPlaying) {
      stopPlayback();
      announce('Audio playback paused.', 'polite');
    } else {
      startPlayback();
    }
  }, [isPlaying, stopPlayback, startPlayback, announce]);

  useEffect(() => {
    playPauseRef.current = handlePlayPause;
  }, [handlePlayPause]);

  useEffect(() => {
    const handleToggleAudio = () => {
      if (playPauseRef.current) playPauseRef.current();
    };
    window.addEventListener('accessed:toggle-audio', handleToggleAudio);
    return () => window.removeEventListener('accessed:toggle-audio', handleToggleAudio);
  }, []);

  const cycleRate = () => {
    const rates = [0.85, 1.0, 1.25, 1.5];
    const nextIdx = (rates.indexOf(rate) + 1) % rates.length;
    const nextRate = rates[nextIdx];
    setRate(nextRate);
    chunkUrlsRef.current = audioUrl ? { 0: audioUrl } : {};
    announce(`Speech speed set to ${nextRate}x`, 'polite');
  };

  return (
    <div className="bg-slate-900 border border-slate-700/80 rounded-xl p-4 shadow-lg space-y-3">
      <audio
        ref={audioRef}
        src={activeAudioUrl || undefined}
        onEnded={() => {
          const total = chunksRef.current.length || 1;
          const nextIdx = chunkIndexRef.current + 1;
          if (nextIdx < total && playChunkRef.current) {
            playChunkRef.current(nextIdx, playSeqRef.current);
          } else {
            chunkIndexRef.current = 0;
            setChunkProgress({ index: 0, total });
            setIsPlaying(false);
            announce('Audio playback completed.', 'polite');
          }
        }}
        onError={() => {
          setIsPlaying(false);
          setIsLoading(false);
          fallbackToWebSpeechFrom(chunkIndexRef.current || 0, playSeqRef.current);
        }}
        className="hidden"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-indigo-950/70 text-indigo-400 border border-indigo-800/40 shrink-0">
            <Volume2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <span>{title}</span>
              {activeAudioUrl && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-950/80 text-emerald-400 border border-emerald-800/50">
                  <Sparkles className="w-2.5 h-2.5" /> Neural Audio Ready
                </span>
              )}
            </div>
            <div className="text-xs text-slate-400 font-mono mt-0.5">
              {currentVoiceName}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant={isPlaying ? 'secondary' : 'primary'}
            size="sm"
            onClick={handlePlayPause}
            disabled={isLoading || !transcript}
            ariaLabel={isPlaying ? `Pause audio: ${title}` : `Play audio: ${title}`}
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
            ) : isPlaying ? (
              <Pause className="w-4 h-4 mr-1.5" />
            ) : (
              <Play className="w-4 h-4 mr-1.5 fill-current" />
            )}
            {isLoading ? 'Preparing...' : isPlaying ? 'Pause' : 'Play'}
          </Button>

          <IconButton
            icon={Square}
            label="Stop audio playback"
            onClick={() => {
              stopPlayback();
              chunkIndexRef.current = 0;
              setChunkProgress((prev) => ({ ...prev, index: 0 }));
            }}
            size="sm"
          />

          <button
            type="button"
            onClick={cycleRate}
            aria-label={`Cycle playback speed, currently ${rate}x`}
            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-mono font-bold text-slate-200 transition-colors cursor-pointer"
          >
            {rate}x
          </button>

          <IconButton
            icon={FileText}
            label={showTranscript ? 'Hide audio transcript' : 'Show audio transcript'}
            onClick={() => setShowTranscript(!showTranscript)}
            active={showTranscript}
            size="sm"
          />

          <IconButton
            icon={RotateCcw}
            label="Reset playback"
            onClick={() => {
              stopPlayback();
              chunkIndexRef.current = 0;
              chunkUrlsRef.current = audioUrl ? { 0: audioUrl } : {};
              setActiveAudioUrl(audioUrl || null);
              setChunkProgress((prev) => ({ ...prev, index: 0 }));
            }}
            size="sm"
          />
        </div>
      </div>

      {isPlaying && (
        <div className="flex items-center justify-center gap-1.5 h-8 px-4 bg-slate-950/60 rounded-lg border border-slate-800/80" aria-hidden="true">
          <div className="w-1.5 bg-indigo-500 rounded-full animate-wave-bar-1" />
          <div className="w-1.5 bg-indigo-400 rounded-full animate-wave-bar-2" />
          <div className="w-1.5 bg-emerald-400 rounded-full animate-wave-bar-3" />
          <div className="w-1.5 bg-indigo-400 rounded-full animate-wave-bar-4" />
          <div className="w-1.5 bg-indigo-500 rounded-full animate-wave-bar-5" />
          <span className="text-[11px] font-mono text-indigo-300 ml-3 tracking-wider uppercase font-semibold">
            Playing Neural Audio ({chunkProgress.total > 1 ? `Part ${chunkProgress.index + 1}/${chunkProgress.total} • ` : ''}{rate}x)
          </span>
        </div>
      )}

      {infoMessage && (
        <div className="flex items-center gap-2 text-xs text-sky-300 bg-sky-950/30 border border-sky-800/40 rounded-lg px-3 py-1.5">
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>{infoMessage}</span>
        </div>
      )}

      {showTranscript && transcript && (
        <div className="p-3 bg-slate-950 border border-slate-800/80 rounded-lg text-xs text-slate-300 leading-relaxed max-h-40 overflow-y-auto font-sans">
          <div className="text-[10px] uppercase font-mono font-bold text-slate-400 mb-1">
            Full Accessible Narration Transcript ({language.toUpperCase()})
          </div>
          {transcript}
        </div>
      )}
    </div>
  );
}
