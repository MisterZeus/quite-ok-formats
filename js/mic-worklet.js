// Hands over the microphone's samples as they come. Used by record() in own-files.js.
registerProcessor("mic", class extends AudioWorkletProcessor {
  process([input]) {
    if (input[0]) this.port.postMessage(input[0].slice());
    return true;
  }
});
