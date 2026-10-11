type RecorderState = {
  stream: MediaStream | null;
  recorder: MediaRecorder | null;
  chunks: Blob[];
  mimeType: string;
  startedAt: number;
  pendingStop: boolean;
  stopResolve: ((blob: Blob | null) => void) | null;
};

const state: RecorderState = {
  stream: null,
  recorder: null,
  chunks: [],
  mimeType: '',
  startedAt: 0,
  pendingStop: false,
  stopResolve: null,
};

function pickMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  if (typeof MediaRecorder === 'undefined') return '';
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}

function canUseTimeslice(mimeType: string): boolean {
  // iOS/Safari mp4 chunks from start(timeslice) do not concatenate into a valid file.
  if (typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    return false;
  }
  return /webm|ogg/i.test(mimeType);
}

function cleanupStream() {
  if (state.stream) {
    state.stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {}
    });
  }
  state.stream = null;
  state.recorder = null;
}

function finish(blob: Blob | null) {
  const resolve = state.stopResolve;
  state.stopResolve = null;
  state.pendingStop = false;
  cleanupStream();
  if (resolve) resolve(blob);
}

export function isVoiceRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== 'undefined'
  );
}

export async function startVoiceRecording(): Promise<void> {
  if (!isVoiceRecordingSupported()) {
    throw new Error('Ta przeglądarka nie obsługuje nagrywania dźwięku.');
  }

  cancelVoiceRecording();

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  if (state.pendingStop) {
    stream.getTracks().forEach((track) => track.stop());
    finish(null);
    return;
  }

  const mimeType = pickMimeType();
  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType })
    : new MediaRecorder(stream);

  state.stream = stream;
  state.recorder = recorder;
  state.chunks = [];
  state.mimeType = recorder.mimeType || mimeType || 'audio/webm';
  state.startedAt = Date.now();

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      state.chunks.push(event.data);
    }
  };

  recorder.onerror = () => {
    finish(null);
  };

  recorder.onstop = () => {
    const blob =
      state.chunks.length > 0
        ? new Blob(state.chunks, { type: state.mimeType || 'audio/webm' })
        : null;
    const elapsed = Date.now() - state.startedAt;
    if (!blob || blob.size < 800 || elapsed < 280) {
      finish(null);
      return;
    }
    finish(blob);
  };

  if (canUseTimeslice(state.mimeType)) {
    recorder.start(120);
  } else {
    recorder.start();
  }
}

export function stopVoiceRecording(): Promise<Blob | null> {
  if (state.stopResolve) {
    return new Promise((resolve) => {
      const previous = state.stopResolve;
      state.stopResolve = (blob) => {
        previous?.(blob);
        resolve(blob);
      };
    });
  }

  return new Promise((resolve) => {
    state.stopResolve = resolve;
    const recorder = state.recorder;
    if (!recorder || recorder.state === 'inactive') {
      if (!recorder) {
        state.pendingStop = true;
        window.setTimeout(() => {
          if (state.pendingStop && !state.recorder) {
            finish(null);
          }
        }, 4000);
      } else {
        finish(null);
      }
      return;
    }

    try {
      if (recorder.state === 'recording') {
        recorder.stop();
      } else {
        finish(null);
      }
    } catch {
      finish(null);
    }
  });
}

export function cancelVoiceRecording() {
  state.pendingStop = false;
  const recorder = state.recorder;
  if (recorder && recorder.state !== 'inactive') {
    try {
      recorder.onstop = null;
      recorder.stop();
    } catch {}
  }
  cleanupStream();
  state.chunks = [];
  if (state.stopResolve) {
    const resolve = state.stopResolve;
    state.stopResolve = null;
    resolve(null);
  }
}
