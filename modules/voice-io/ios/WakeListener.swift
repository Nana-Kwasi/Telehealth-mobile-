import AVFoundation
import Speech

/// "Hi Nessa" on the patient dashboards.
///
/// Apple's speech recogniser, ON THE DEVICE ONLY (`requiresOnDeviceRecognition`): what the
/// microphone hears while waiting for the wake phrase never leaves the phone. Only after the
/// phrase is heard does the app open the assistant, and from then on the assistant's own voice
/// mode (and its consent) applies.
///
/// It has its own engine and is always stopped before the assistant's voice mode starts, so the
/// two never hold the microphone at once. Recognition tasks are restarted every ~50 s (Apple caps
/// a task at about a minute) and after each final result.
final class WakeListener {
  static let phrases = ["hi nessa", "hey nessa", "hi nesa", "hey nesa", "hi vanessa", "hey vanessa",
                        "hi nisa", "hey nisa", "hi neesa", "hello nessa", "hi, nessa", "hey, nessa"]

  private let engine = AVAudioEngine()
  private var recognizer: SFSpeechRecognizer?
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var restartTimer: Timer?
  private var settleTimer: Timer?
  private var running = false
  private var pendingAfter: String?
  var onWake: ((String) -> Void)?
  var onError: ((String) -> Void)?

  static func requestPermission(_ done: @escaping (Bool) -> Void) {
    SFSpeechRecognizer.requestAuthorization { status in
      guard status == .authorized else { DispatchQueue.main.async { done(false) }; return }
      AVAudioSession.sharedInstance().requestRecordPermission { ok in
        DispatchQueue.main.async { done(ok) }
      }
    }
  }

  static var supported: Bool {
    guard let r = SFSpeechRecognizer(locale: Locale(identifier: "en-US")) else { return false }
    return r.supportsOnDeviceRecognition
  }

  func start() throws {
    if running { return }
    guard let r = SFSpeechRecognizer(locale: Locale(identifier: "en-US")), r.supportsOnDeviceRecognition else {
      throw NSError(domain: "WakeListener", code: 1, userInfo: [NSLocalizedDescriptionKey: "On-device speech is not available"])
    }
    recognizer = r
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth, .mixWithOthers])
    try session.setActive(true)

    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    input.removeTap(onBus: 0)
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
      self?.request?.append(buffer)
    }
    engine.prepare()
    try engine.start()
    running = true
    beginTask()
  }

  func stop() {
    running = false
    restartTimer?.invalidate(); restartTimer = nil
    settleTimer?.invalidate(); settleTimer = nil
    task?.cancel(); task = nil
    request?.endAudio(); request = nil
    if engine.isRunning { engine.stop() }
    engine.inputNode.removeTap(onBus: 0)
    pendingAfter = nil
  }

  private func beginTask() {
    guard running, let recognizer = recognizer else { return }
    task?.cancel()
    let req = SFSpeechAudioBufferRecognitionRequest()
    req.shouldReportPartialResults = true
    req.requiresOnDeviceRecognition = true
    req.contextualStrings = ["Nessa", "Hi Nessa", "Hey Nessa"]
    if #available(iOS 16.0, *) { req.addsPunctuation = false }
    request = req
    task = recognizer.recognitionTask(with: req) { [weak self] result, error in
      guard let self = self, self.running else { return }
      if let result = result {
        self.heard(result.bestTranscription.formattedString, final: result.isFinal)
        if result.isFinal { self.restartSoon() }
      } else if error != nil {
        self.restartSoon()
      }
    }
    restartTimer?.invalidate()
    restartTimer = Timer.scheduledTimer(withTimeInterval: 50, repeats: false) { [weak self] _ in
      self?.restartSoon()
    }
  }

  private func restartSoon() {
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in
      guard let self = self, self.running, self.pendingAfter == nil else { return }
      self.request?.endAudio()
      self.beginTask()
    }
  }

  /// Text after the wake phrase, or nil when the phrase was not said.
  static func afterPhrase(_ text: String) -> String? {
    let lower = text.lowercased()
    var best: Range<String.Index>?
    for p in phrases {
      if let r = lower.range(of: p, options: .backwards), best == nil || r.lowerBound > best!.lowerBound { best = r }
    }
    guard let r = best else { return nil }
    let tail = String(text[r.upperBound...]).trimmingCharacters(in: CharacterSet(charactersIn: " ,.!?"))
    return tail
  }

  private func heard(_ text: String, final: Bool) {
    guard let after = WakeListener.afterPhrase(text) else { return }
    pendingAfter = after
    // Wait for a short pause so the whole question is caught, then hand it over.
    settleTimer?.invalidate()
    let delay: TimeInterval = final ? 0.05 : (after.isEmpty ? 1.6 : 1.2)
    settleTimer = Timer.scheduledTimer(withTimeInterval: delay, repeats: false) { [weak self] _ in
      guard let self = self, self.running else { return }
      let q = self.pendingAfter ?? ""
      self.stop()
      self.onWake?(q)
    }
  }
}
