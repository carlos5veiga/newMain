importScripts('avaliacao-core.js');
self.onmessage = ({ data }) => {
  try {
    const frames = LabEvaluation.frames(data.samples, data.sampleRate, { thresholdDb: data.thresholdDb });
    const notes = LabEvaluation.segment(frames);
    self.postMessage({ report: LabEvaluation.compare(data.expected, notes), detected: notes.length,
      signal: { peakRms: Math.max(0, ...frames.map(f => f.rms)), voicedFrames: frames.filter(f => f.midi != null).length, totalFrames: frames.length },
      clipped: frames.filter(f => f.clipped).length / Math.max(1, frames.length) });
  } catch (error) { self.postMessage({ error: error.message }); }
};
