import { useState, useCallback } from "react";

// Known offsets for standardizing dB values across common devices.
// A real app would have a much larger lookup table.
const getDeviceOffset = () => {
  const userAgent = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    return 3.0; // iPhones tend to read lower
  }
  return 0.0;
};

export const useNoiseSampler = () => {
  const [isSampling, setIsSampling] = useState(false);
  const [dbLevel, setDbLevel] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sampleNoise = useCallback(async (): Promise<number | null> => {
    setIsSampling(true);
    setError(null);
    setDbLevel(null);

    let stream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();

      analyser.fftSize = 2048;
      source.connect(analyser);

      const bufferLength = analyser.fftSize;
      const dataArray = new Float32Array(bufferLength);

      return new Promise((resolve) => {
        // Collect RMS values over 2 seconds
        const rmsValues: number[] = [];
        const interval = setInterval(() => {
          analyser.getFloatTimeDomainData(dataArray);
          let sumSquares = 0.0;
          for (let i = 0; i < bufferLength; i++) {
            sumSquares += dataArray[i] * dataArray[i];
          }
          const rms = Math.sqrt(sumSquares / bufferLength);
          if (rms > 0) rmsValues.push(rms);
        }, 100);

        setTimeout(() => {
          clearInterval(interval);

          // Calculate average RMS
          const avgRms = rmsValues.length > 0
            ? rmsValues.reduce((a, b) => a + b, 0) / rmsValues.length
            : 0;

          // Convert to dB. Reference level depends on mic hardware, but standard math is 20*log10(rms) + constant.
          // Since RMS of float32 is between 0 and 1, log is negative. We shift it to human scale (e.g. + 100).
          let db = 0;
          if (avgRms > 0) {
            db = 20 * Math.log10(avgRms) + 100 + getDeviceOffset();
          }

          // Clamp
          if (db < 20) db = 20;
          if (db > 140) db = 140;

          setDbLevel(db);
          setIsSampling(false);

          // CRITICAL: Stop microphone immediately
          if (stream) {
            stream.getTracks().forEach((track) => track.stop());
          }
          if (audioContext && audioContext.state !== "closed") {
            audioContext.close();
          }

          resolve(db);
        }, 2000);
      });
    } catch (err: unknown) {
      const error = err as Error;
      console.error(error);
      setError(error.message || "Failed to access microphone.");
      setIsSampling(false);
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
      if (audioContext && audioContext.state !== "closed") {
        audioContext.close();
      }
      return null;
    }
  }, []);

  return { sampleNoise, isSampling, dbLevel, error };
};
