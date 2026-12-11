/** Recording the learner's voice and asking the browser what it heard. Nothing is stored or uploaded here. */

/** The device can record the microphone in this browser. */
export function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia !== undefined
}
