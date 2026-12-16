declare module "signalsmith-stretch" {
  export interface StretchNode extends AudioWorkletNode {
    schedule(options: { active: boolean; semitones: number; formantCompensation: boolean }): Promise<void>;
    latency(): Promise<number>;
    stop(): Promise<void>;
  }

  export default function createStretch(context: BaseAudioContext): Promise<StretchNode>;
}
