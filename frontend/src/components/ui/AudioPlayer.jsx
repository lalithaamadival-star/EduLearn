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

  const audioRef = useRef(null);
  const utteranceRef = useRef(null);
  const abortControllerRef = useRef(null);
  const playSeqRef = useRef(0);
  const playPauseRef = useRef(null);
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
    setActiveAudioUrl(audioUrl || null);
    setCurrentVoiceName(voiceName);
    setInfoMessage(null);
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

  const fallbackToWebSpeech = useCallback((seqToken) => {
    if (seqToken !== undefined && seqToken !== playSeqRef.current) return;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && transcript) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(transcript);
      utterance.rate = rate;
      utterance.lang = resolveWebSpeechLang(language);
      utterance.onend = () => {
        setIsPlaying(false);
        announce('Audio playback completed.', 'polite');
      };
      utterance.onerror = () => {
        setIsPlaying(false);
      };
      utteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
      setIsPlaying(true);
      announce('Playing through device speech synthesizer.', 'polite', false);
    } else {
      setIsPlaying(false);
      announce('Speech synthesis unavailable.', 'assertive');
    }
  }, [transcript, rate, language, announce]);

  const startPlayback = useCallback(async () => {
    stopCurrentAudio();
    const mySeq = ++playSeqRef.current;

    if (activeAudioUrl && audioRef.current) {
      try {
        audioRef.current.playbackRate = rate;
        await audioRef.current.play();
        if (mySeq !== playSeqRef.current) return;
        setIsPlaying(true);
        announce('Audio playback started.', 'polite', false);
        return;
      } catch {
        if (mySeq !== playSeqRef.current) return;
      }
    }

    if (!transcript) return;

    setIsLoading(true);
    setInfoMessage(null);
    announce('Generating neural speech narration...', 'polite', false);

    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch {}
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await api.synthesizeTTS(transcript, language, voiceId, {
        signal: controller.signal,
        speed: rate
      });

      if (mySeq !== playSeqRef.current) return;

      if (res && res.audio_url && !res.use_browser_fallback) {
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
              fallbackToWebSpeech(mySeq);
            }
          });
        }
        return;
      }

      setCurrentVoiceName(res?.voice_name || 'Browser Web Speech Fallback');
      if (res?.error_detail) setInfoMessage(res.error_detail);
      fallbackToWebSpeech(mySeq);
    } catch (err) {
      if (mySeq !== playSeqRef.current || err?.name === 'AbortError') return;
      setInfoMessage('Backend audio unreachable; using device Web Speech engine.');
      fallbackToWebSpeech(mySeq);
    } finally {
      if (mySeq === playSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [stopCurrentAudio, activeAudioUrl, rate, transcript, language, voiceId, announce, fallbackToWebSpeech]);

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
    announce(`Speech speed set to ${nextRate}x`, 'polite');
  };

  return (
    <div className="bg-slate-900 border border-slate-700/80 rounded-xl p-4 shadow-lg space-y-3">
      <audio
        ref={audioRef}
        src={activeAudioUrl || undefined}
        onEnded={() => {
          setIsPlaying(false);
          announce('Audio playback completed.', 'polite');
        }}
        onError={() => {
          setIsPlaying(false);
          setIsLoading(false);
          fallbackToWebSpeech(playSeqRef.current);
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
            onClick={stopPlayback}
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
              setActiveAudioUrl(null);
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
            Playing Neural Audio ({rate}x)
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
        <div className="p-3 bg-slate-950 border border-slate-800/80 rounded-lg text-xs text-slate-300 leading-relaxed max-h-36 overflow-y-auto font-sans">
          <div className="text-[10px] uppercase font-mono font-bold text-slate-400 mb-1">
            Accessible Transcript ({language.toUpperCase()})
          </div>
          {transcript}
        </div>
      )}
    </div>
  );
}
