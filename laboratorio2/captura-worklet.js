/* PCM capture on the audio thread. No microphone monitoring. */
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Float32Array(4096); this.used = 0;
    this.channel = 'auto';
    this.port.onmessage = ({ data }) => {
      if (data === 'flush') { this.send(); this.port.postMessage({ done: true }); }
      else if (data?.channel) this.channel = data.channel;
    };
  }
  send() { if (this.used) { const chunk = this.buffer.slice(0, this.used); this.port.postMessage({ chunk }, [chunk.buffer]); this.used = 0; } }
  process(inputs) {
    const channels = inputs[0] || [];
    let index = this.channel === 'right' ? 1 : 0;
    if (this.channel === 'auto') {
      let maximum = -1;
      channels.forEach((channel, i) => { let energy = 0; for (const v of channel) energy += v * v; if (energy > maximum) { maximum = energy; index = i; } });
    }
    const channel = channels[index], length = channels[0]?.length || 128;
    for (let i = 0; i < length; i++) { this.buffer[this.used++] = channel?.[i] || 0; if (this.used === this.buffer.length) this.send(); }
    return true;
  }
}
registerProcessor('lab-capture', CaptureProcessor);
