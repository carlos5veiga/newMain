importScripts('pitch-core.js');
let recent = [], lastTime = -Infinity, lastChannel = null;
self.onmessage = ({ data }) => {
  try {
    const result = VocalPitch.detect(data.samples, data.rate, data.options);
    if (!result.pitch || data.channel !== lastChannel || data.time - lastTime > .2 || (recent.length && Math.abs(result.pitch.midi - recent.at(-1)) > .7)) recent = [];
    if (result.pitch) {
      recent.push(result.pitch.midi); if (recent.length > 3) recent.shift();
      const sorted = [...recent].sort((a, b) => a - b), midi = sorted[Math.floor(sorted.length / 2)];
      result.pitch = { ...VocalPitch.describe(VocalPitch.frequency(midi)), confidence: result.pitch.confidence };
    }
    lastTime = data.time; lastChannel = data.channel;
    self.postMessage({ ...result, time: data.time, channel: data.channel, channels: data.channels });
  } catch (error) { self.postMessage({ error: error.message }); }
};
