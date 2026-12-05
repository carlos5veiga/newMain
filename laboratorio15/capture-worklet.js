/* Capture only: the output remains silent. Analysis runs in a separate Worker. */
class VocalCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 2 ** Math.ceil(Math.log2(sampleRate * .08));
    this.ring = new Float32Array(this.size); this.write = 0; this.filled = 0; this.elapsed = 0;
    this.hop = Math.max(128, Math.round(sampleRate * .035 / 128) * 128);
    this.selection = 'auto'; this.active = 0;
    this.port.onmessage = ({ data }) => {
      if (data.channel !== undefined) { this.selection = data.channel; this.filled = 0; }
    };
  }
  process(inputs) {
    const channels = inputs[0] || [], length = channels[0]?.length || 128;
    let index = Number(this.selection);
    if (this.selection === 'auto') {
      const energies = channels.map(c => { let sum = 0; for (const v of c) sum += v * v; return sum; });
      index = Math.min(this.active, Math.max(0, channels.length - 1));
      energies.forEach((energy, i) => { if (energy > (energies[index] || 0) * 1.5) index = i; });
    }
    if (index !== this.active) { this.active = index; this.filled = 0; }
    const channel = channels[index];
    for (let i = 0; i < length; i++) {
      this.ring[this.write] = channel?.[i] || 0;
      this.write = (this.write + 1) % this.size;
    }
    this.filled = Math.min(this.size, this.filled + length); this.elapsed += length;
    if (this.filled === this.size && this.elapsed >= this.hop) {
      this.elapsed = 0;
      const samples = new Float32Array(this.size);
      samples.set(this.ring.subarray(this.write)); samples.set(this.ring.subarray(0, this.write), this.size - this.write);
      this.port.postMessage({ samples, time: currentTime + length / sampleRate, channel: index, channels: channels.length }, [samples.buffer]);
    }
    return true;
  }
}
registerProcessor('vocal-capture', VocalCapture);
