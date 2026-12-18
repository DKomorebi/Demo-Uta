import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { StretchNode } from "signalsmith-stretch";

export function usePitchShift(
  sourceRef: RefObject<MediaElementAudioSourceNode | null>,
  analyserRef: RefObject<AnalyserNode | null>,
) {
  const [semitones, setSemitones] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const latencyRef = useRef(0);
  const pending = useRef<Promise<StretchNode> | null>(null);
  const processor = useRef<StretchNode | null>(null);

  const bypass = useCallback(() => {
    const node = processor.current;
    const source = sourceRef.current;
    const analyser = analyserRef.current;
    if (node && source && analyser) {
      node.onprocessorerror = null;
      if (!latencyRef.current) return;
      source.disconnect();
      source.connect(analyser);
      node.disconnect();
      void node.stop();
    }
    latencyRef.current = 0;
  }, [sourceRef, analyserRef]);

  const resetPitch = useCallback(() => {
    setSemitones(0);
    setLoading(false);
    setError("");
  }, []);

  useEffect(() => () => {
    processor.current?.disconnect();
    processor.current?.port.close();
  }, []);

  useEffect(() => {
    if (!semitones) {
      bypass();
      setLoading(false);
      return;
    }

    const source = sourceRef.current;
    const analyser = analyserRef.current;
    const context = source?.context;
    let cancelled = false;
    let timeout: number;

    function fallback() {
      if (cancelled) return;
      cancelled = true;
      window.clearTimeout(timeout);
      bypass();
      resetPitch();
      processor.current?.port.close();
      processor.current = null;
      pending.current = null;
      setError("变调不可用，已恢复原调");
    }

    async function applyPitch() {
      if (!source || !analyser || !context?.audioWorklet) return fallback();
      setError("");
      if (!processor.current) setLoading(true);
      if (!pending.current) {
        pending.current = import("signalsmith-stretch").then(({ default: createStretch }) => {
          // Load the processor as a same-origin script under the deployed CSP.
          createStretch.moduleUrl = "/api/pitch-worklet";
          return createStretch(context);
        });
      }
      const node = await pending.current;
      if (cancelled) return;
      processor.current = node;
      node.onprocessorerror = fallback;
      const [, latency] = await Promise.all([
        node.schedule({ active: true, semitones, formantCompensation: true }),
        node.latency(),
      ]);
      if (cancelled) return;
      if (!Number.isFinite(latency) || latency <= 0) return fallback();
      window.clearTimeout(timeout);
      // Keep the dry path intact until the worklet has acknowledged the change.
      if (!latencyRef.current) {
        source.connect(node);
        node.connect(analyser);
        source.disconnect(analyser);
      }
      latencyRef.current = latency;
      setLoading(false);
    }

    timeout = window.setTimeout(fallback, 10000);
    void applyPitch().catch(fallback);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [semitones, sourceRef, analyserRef, resetPitch, bypass]);

  return { semitones, setSemitones, resetPitch, latencyRef, loading, error };
}
