declare module "signalsmith-stretch" {
  export interface StretchNode extends AudioWorkletNode {
    schedule(options: { active: boolean; semitones: number; formantCompensation: boolean }): Promise<void>;
    latency(): Promise<number>;
    stop(): Promise<void>;
  }

  const createStretch: {
    (context: BaseAudioContext): Promise<StretchNode>;
    moduleUrl?: string;
  };
  export default createStretch;
}
