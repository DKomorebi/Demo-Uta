const size = 4096;
const hop = size / 4;
const half = size / 2;
const wrap = size - 1;
const binHz = sampleRate / size;
const energyRate = 1 - Math.exp(-hop / (sampleRate * 0.04));

// 预计算窗函数和 FFT 旋转因子，音频线程只复用固定大小的缓冲区。
const windowing = new Float32Array(size);
const cosine = new Float32Array(half);
const sine = new Float32Array(half);
const reverse = new Uint16Array(size);
const weight = new Float32Array(half + 1);
const balancedLimit = new Float32Array(half + 1);
const balancedStrength = 1 - 0.25 ** 1.6;
for (let i = 0; i < size; i++) {
  windowing[i] = Math.sin(Math.PI * i / size);
  reverse[i] = (reverse[i >> 1] >> 1) | ((i & 1) * half);
  if (i < half) {
    cosine[i] = Math.cos(2 * Math.PI * i / size);
    sine[i] = Math.sin(2 * Math.PI * i / size);
    const hz = i * binHz;
    // 低频渐入放宽至 350 Hz，减少贝斯和底鼓厚度的损失。
    weight[i] = Math.max(0, Math.min(1, (hz - 130) / 220, (9000 - hz) / 2500));
    // 25% 时给中低频和高频留出更多空间，过渡带避免音色突变。
    const presence = Math.max(0, Math.min(1, (hz - 400) / 800, (6500 - hz) / 3000));
    const limitDb = 8 + 9 * presence;
    balancedLimit[i] = (1 - 10 ** (-limitDb / 20)) / balancedStrength;
  }
}

// 原地 radix-2 FFT。逆变换的归一化与合成窗一起完成。
function fft(real, imag, inverse) {
  for (let i = 0; i < size; i++) {
    const j = reverse[i];
    if (j <= i) continue;
    const re = real[i];
    const im = imag[i];
    real[i] = real[j];
    imag[i] = imag[j];
    real[j] = re;
    imag[j] = im;
  }
  for (let span = 1; span < size; span *= 2) {
    const step = half / span;
    for (let start = 0; start < size; start += span * 2) {
      for (let i = start, k = 0; i < start + span; i++, k += step) {
        const j = i + span;
        const sin = inverse ? sine[k] : -sine[k];
        const re = real[j] * cosine[k] - imag[j] * sin;
        const im = real[j] * sin + imag[j] * cosine[k];
        real[j] = real[i] - re;
        imag[j] = imag[i] - im;
        real[i] += re;
        imag[i] += im;
      }
    }
  }
}

class VocalReduction extends AudioWorkletProcessor {
  constructor() {
    super();
    this.left = new Float32Array(size);
    this.right = new Float32Array(size);
    this.removal = new Float32Array(size);
    this.mid = new Float32Array(size);
    this.side = new Float32Array(size);
    this.midImag = new Float32Array(size);
    this.sideImag = new Float32Array(size);
    this.energy = new Float32Array(half);
    this.mask = new Float64Array(half + 1);
    this.protection = 0;
    this.harmonics = new Float32Array(Math.min(half, Math.ceil(1200 / binHz)));
    this.bassSpectrum = new Float32Array(this.harmonics.length);
    this.bassRoot = 0;
    this.bassConfidence = 0;
    this.position = 0;
    this.filled = 0;
    this.target = 0;
    this.strength = 0;
    this.singing = true;
    this.vocalGain = 1;
    this.mix = 0;
    // 让滑块中段有更明显的响度变化，保留量 50% 对应约 -9.6 dB。
    this.port.onmessage = event => {
      if (typeof event.data === "object") {
        this.singing = event.data.singing;
        if (!this.mix) this.vocalGain = this.singing ? 1 : 0;
        return;
      }
      const level = 1 - event.data;
      this.target = 1 - level ** 1.6;
      // 25% 以下连续放开保护，0% 完整沿用强消除掩码。
      const blend = Math.min(1, level / 0.25);
      this.protection = blend * blend * (3 - 2 * blend);
    };
  }

  // 比较低频候选的泛音结构，避免底鼓短暂盖过贝斯时跟错音高。
  trackBass() {
    const { bassSpectrum: power, harmonics, mid, midImag } = this;
    harmonics.fill(0);
    for (let i = 1; i < power.length; i++) {
      power[i] = mid[i] ** 2 + midImag[i] ** 2;
    }

    let bestScore = 0;
    let root = 0;
    let matches = 0;
    for (let i = Math.max(2, Math.round(35 / binHz)); i * binHz <= 125; i++) {
      if (power[i] < 1e-9 || power[i] <= power[i - 1] || power[i] < power[i + 1]) continue;
      // 在对数谱上插值，减少基音定位误差在高次泛音上的累积。
      const left = Math.log(power[i - 1] + 1e-12);
      const right = Math.log(power[i + 1] + 1e-12);
      const peak = Math.log(power[i] + 1e-12);
      const candidate = i + 0.5 * (right - left) / (2 * peak - left - right + 1e-10);
      const follows = Math.abs(candidate - this.bassRoot) < 0.55;
      let hits = 0;
      for (let n = 2; n <= 6; n++) {
        const bin = Math.round(candidate * n);
        const nearby = power[bin - 1] + power[bin] + power[bin + 1];
        const background = power[bin - 2] + power[bin + 2];
        if (nearby > Math.max(0.006 * power[i], 2 * background)) hits++;
      }
      if (hits < 2 && !(follows && hits && this.bassConfidence > 0.45)) continue;
      const continuity = follows ? 1 + this.bassConfidence : 1;
      const score = Math.sqrt(power[i]) * hits * continuity;
      if (score > bestScore) {
        bestScore = score;
        root = candidate;
        matches = hits;
      }
    }

    // 短暂缺失只保留音高记忆，不把旧音的保护范围套到下一帧。
    if (!root) {
      this.bassConfidence *= 1 - energyRate;
      if (this.bassConfidence < 0.05) this.bassRoot = 0;
      return;
    }
    const continuing = Math.abs(root - this.bassRoot) < 0.55;
    if (!continuing) this.bassConfidence = 0;
    this.bassConfidence += energyRate * (Math.min(1, matches / 2) - this.bassConfidence);
    this.bassRoot = continuing ? 0.75 * root + 0.25 * this.bassRoot : root;

    // 保护带随音高移动。新音保留拨弦起音，连续出现后再提高泛音保护。
    const base = Math.round(root);
    const attack = Math.max(0, 1 - 2 * this.energy[base] / (power[base] + 1e-10));
    const confidence = Math.max(this.bassConfidence, 0.55 * attack);
    for (let n = 2; n <= 18 && this.bassRoot * n < harmonics.length; n++) {
      const target = this.bassRoot * n;
      const width = 1.6 + n * 0.13;
      const taper = Math.min(1, (1200 - target * binHz) / 650);
      const depth = (0.55 + 0.35 * confidence) * taper;
      const end = Math.min(harmonics.length, target + width);
      for (let i = Math.max(1, Math.ceil(target - width)); i < end; i++) {
        const distance = (i - target) / width;
        const support = power[base] / (power[base] + 0.4 * power[i] + 1e-10);
        harmonics[i] = Math.max(harmonics[i], depth * (1 - distance * distance) * support);
      }
    }
  }

  analyse() {
    const { mid, side, midImag, sideImag } = this;
    for (let i = 0; i < size; i++) {
      const index = (this.position + i) & wrap;
      const left = this.left[index];
      const right = this.right[index];
      mid[i] = (left + right) * 0.5 * windowing[i];
      side[i] = (left - right) * 0.5 * windowing[i];
    }
    midImag.fill(0);
    sideImag.fill(0);
    fft(mid, midImag, false);
    fft(side, sideImag, false);

    this.trackBass();
    for (let bin = 1; bin < half; bin++) {
      const center = mid[bin] ** 2 + midImag[bin] ** 2;
      const stereo = side[bin] ** 2 + sideImag[bin] ** 2;
      // 参考 Audacity vocalrediso.ny 的 Strength=1 功率比加权。
      // 这里中置已除以 2，且将负权重截为零，避免放大侧向占优的频点。
      const centerWeight = Math.max(0, 1 - stereo / (center + 1e-10));
      const hz = bin * binHz;
      const energy = center + stereo;
      const onset = Math.max(0, 1 - 2 * this.energy[bin] / (energy + 1e-10));
      this.energy[bin] += energyRate * (energy - this.energy[bin]);

      // 检查 40–125 Hz 的基音是否支持当前泛音。低频已按升序更新。
      let bassProtection = 0;
      if (hz > 130 && hz < 500) {
        let fundamental = 0;
        for (let harmonic = 2; harmonic <= 5; harmonic++) {
          const baseHz = hz / harmonic;
          if (baseHz < 40 || baseHz > 125) continue;
          fundamental = Math.max(fundamental, this.energy[Math.round(bin / harmonic)]);
        }
        const taper = Math.min(1, (500 - hz) / 150);
        bassProtection = 0.45 * taper * fundamental / (fundamental + energy + 1e-10);
      }
      // 主唱频段只轻微保留起音，低音和高频拨弦、鼓点多保留一些。
      const transientProtection = onset * (hz < 500 || hz > 4500 ? 0.35 : 0.1);
      const harmonicProtection = this.harmonics[bin] ?? 0;
      this.mask[bin] = weight[bin] * centerWeight
        * (1 - bassProtection) * (1 - harmonicProtection) * (1 - transientProtection);
    }

    const { mask, protection } = this;
    for (let bin = 1; bin < half; bin++) {
      // 只填平过深的衰减，不加重相邻频点或受保护泛音的消除。
      const smooth = (mask[bin - 1] + 2 * mask[bin] + mask[bin + 1]) / 4;
      const balanced = Math.min(mask[bin], smooth, balancedLimit[bin]);
      const amount = mask[bin] + protection * (balanced - mask[bin]);
      mid[bin] *= amount;
      midImag[bin] *= amount;
      mid[size - bin] = mid[bin];
      midImag[size - bin] = -midImag[bin];
    }
    mid[0] = mid[half] = 0;
    fft(mid, midImag, true);
    // 四帧重叠时正弦窗平方之和为 2。
    for (let i = 0; i < size; i++) {
      const index = (this.position + i) & wrap;
      const scale = windowing[i] / (2 * size);
      this.removal[index] += mid[i] * scale;
    }
  }

  process([input], [output]) {
    const left = input[0];
    const right = input[1] || left;
    if (!left) return true;
    if (!this.target && !this.mix) {
      output[0].set(left);
      output[1].set(right);
      if (this.filled) {
        this.filled = this.position = this.strength = 0;
        this.left.fill(0);
        this.right.fill(0);
        this.removal.fill(0);
        this.energy.fill(0);
        this.bassRoot = 0;
        this.bassConfidence = 0;
      }
      return true;
    }

    // 等延迟线填满后再淡入，避免启用时出现一帧静音。
    const fadeStep = 1 / (sampleRate * 0.012);
    // 间奏只淡出扣除量，保持延迟线运行，避免乐器和节拍跳变。
    const vocalStep = 1 / (sampleRate * (this.singing ? 0.16 : 0.28));
    for (let i = 0; i < left.length; i++) {
      const pos = this.position;
      if (this.filled === size) {
        this.mix = this.target ? Math.min(1, this.mix + fadeStep) : Math.max(0, this.mix - fadeStep);
      }
      this.strength += (this.target - this.strength) * fadeStep;
      this.vocalGain = this.singing
        ? Math.min(1, this.vocalGain + vocalStep)
        : Math.max(0, this.vocalGain - vocalStep);
      const cut = this.removal[pos] * this.strength * this.vocalGain;
      output[0][i] = left[i] + this.mix * (this.left[pos] - cut - left[i]);
      output[1][i] = right[i] + this.mix * (this.right[pos] - cut - right[i]);
      this.removal[pos] = 0;
      this.left[pos] = left[i];
      this.right[pos] = right[i];
      this.position = (pos + 1) & wrap;
      this.filled = Math.min(size, this.filled + 1);
      if (this.position % hop === 0) this.analyse();
    }
    return true;
  }
}

registerProcessor("vocal-reduction", VocalReduction);
