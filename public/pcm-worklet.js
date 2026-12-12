class PCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();

    this.buffer = [];
    this.targetSampleRate = 16000;

    this.samplesPerChunk = 320;
  }

  process(inputs) {
    const input = inputs[0];

    if (!input || !input[0]) {
      return true;
    }

    const channel = input[0];

    /*
     * Browser AudioContext usually runs at 48kHz.
     * Gemini expects 16kHz PCM.
     */
    const ratio =
      sampleRate / this.targetSampleRate;

    const outputLength = Math.floor(
      channel.length / ratio
    );

    for (let i = 0; i < outputLength; i++) {
      const index = Math.floor(i * ratio);

      const value = channel[index] ?? 0;

      const clamped = Math.max(
        -1,
        Math.min(1, value)
      );

      this.buffer.push(
        clamped * 32767
      );
    }

    while (
      this.buffer.length >=
      this.samplesPerChunk
    ) {
      const chunk =
        new Int16Array(
          this.samplesPerChunk
        );

      for (
        let i = 0;
        i < this.samplesPerChunk;
        i++
      ) {
        chunk[i] =
          this.buffer.shift();
      }

      this.port.postMessage(
        chunk.buffer,
        [chunk.buffer]
      );
    }

    return true;
  }
}

registerProcessor(
  "pcm-processor",
  PCMProcessor
);