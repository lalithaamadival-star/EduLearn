import { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../../services/api';

function resolveRecognitionLang(language) {
  if (language === 'kn') return 'kn-IN';
  if (language === 'hi') return 'hi-IN';
  return 'en-US';
}

/**
 * Dual Speech-to-Text hook supporting MediaRecorder -> server STT (/api/speech/transcribe)
 * with automatic fallback to browser SpeechRecognition when microphone capture or backend is unavailable.
 */
export function useSpeechToText({ language = 'en', onTranscript, onStatus } = {}) {
  const [isListening, setIsListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);

  const recognitionRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const onTranscriptRef = useRef(onTranscript);
  const onStatusRef = useRef(onStatus);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
    onStatusRef.current = onStatus;
  });

  const stopMediaCaptureTracks = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || (!('SpeechRecognition' in window) && !('webkitSpeechRecognition' in window))) {
      recognitionRef.current = null;
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognizer = new SpeechRecognition();
    recognizer.continuous = false;
    recognizer.interimResults = false;
    recognizer.lang = resolveRecognitionLang(language);

    recognizer.onresult = (event) => {
      const text = Array.from(event.results)
        .map((res) => res[0].transcript)
        .join('')
        .trim();
      if (text && onTranscriptRef.current) {
        onTranscriptRef.current(text);
      }
    };

    recognizer.onerror = () => {
      setIsListening(false);
      onStatusRef.current?.('Voice input stopped.', 'polite');
    };

    recognizer.onend = () => {
      setIsListening(false);
      onStatusRef.current?.('Voice transcription ready for review.', 'polite');
    };

    recognitionRef.current = recognizer;
    return () => {
      try {
        recognizer.abort?.();
        recognizer.stop?.();
      } catch {}
      recognitionRef.current = null;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      stopMediaCaptureTracks();
      setIsListening(false);
    };
  }, [language, stopMediaCaptureTracks]);

  const stopListening = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }
    setIsListening(false);
  }, []);

  const toggleListening = useCallback(async () => {
    if (transcribing) return;

    if (isListening) {
      stopListening();
      return;
    }

    const canRecord =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    if (canRecord) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        const mimeType = MediaRecorder.isTypeSupported?.('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported?.('audio/webm')
            ? 'audio/webm'
            : '';
        const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        audioChunksRef.current = [];

        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            audioChunksRef.current.push(event.data);
          }
        };

        recorder.onstop = async () => {
          stopMediaCaptureTracks();
          mediaRecorderRef.current = null;
          const chunks = audioChunksRef.current;
          audioChunksRef.current = [];
          if (!chunks.length) return;

          const audioBlob = new Blob(chunks, { type: mimeType || 'audio/webm' });
          setTranscribing(true);
          onStatusRef.current?.('Transcribing speech via STT engine...', 'polite');
          try {
            const sttRes = await api.transcribeSpeech(audioBlob, language || 'en', 'voice-input.webm');
            if (sttRes?.transcribed_text) {
              onTranscriptRef.current?.(sttRes.transcribed_text);
              onStatusRef.current?.('Voice transcription ready for review.', 'polite');
            } else if (sttRes?.use_browser_speech) {
              onStatusRef.current?.(
                'Live server STT unavailable; try browser speech input or keyboard entry.',
                'assertive'
              );
            }
          } catch {
            onStatusRef.current?.('Voice transcription failed. You can retry or type text.', 'assertive');
          } finally {
            setTranscribing(false);
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start();
        setIsListening(true);
        onStatusRef.current?.('Recording speech. Click microphone again when finished.', 'polite');
        return;
      } catch {
        stopMediaCaptureTracks();
      }
    }

    if (!recognitionRef.current) {
      onStatusRef.current?.(
        'Speech recognition is not supported on this browser. Keyboard entry is available.',
        'assertive'
      );
      return;
    }

    try {
      recognitionRef.current.start();
      setIsListening(true);
      onStatusRef.current?.('Listening via browser speech engine. Speak clearly.', 'polite');
    } catch {
      onStatusRef.current?.('Could not start voice input. Please retry.', 'assertive');
    }
  }, [transcribing, isListening, language, stopListening, stopMediaCaptureTracks]);

  return { isListening, transcribing, toggleListening, stopListening };
}
