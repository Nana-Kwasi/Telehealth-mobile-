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
  // Each recognition round has a number. Cancelling a round makes its handler
  // fire with an error; without this check that error restarted listening, which
  // cancelled the new round, and so on — rounds lasted a fraction of a second
  // and the phrase was never heard.
  private var generation = 0
  private var tapInstalled = false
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
    WakeListener.log("start (on-device: \(r.supportsOnDeviceRecognition))")
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth, .mixWithOthers])
    try session.setActive(true)

    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    input.removeTap(onBus: 0)
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
      self?.request?.append(buffer)
    }
    tapInstalled = true
    engine.prepare()
    try engine.start()
    running = true
    beginTask()
  }

  func stop() {
    if !running && !tapInstalled { return }
    running = false
    restartTimer?.invalidate(); restartTimer = nil
    settleTimer?.invalidate(); settleTimer = nil
    task?.cancel(); task = nil
    request?.endAudio(); request = nil
    // Only touch the engine if it was really started: poking a stopped engine's input
    // while the assistant's engine owns the microphone could disturb it.
    if tapInstalled {
      if engine.isRunning { engine.stop() }
      engine.inputNode.removeTap(onBus: 0)
      tapInstalled = false
    }
    pendingAfter = nil
  }

  private func beginTask() {
    guard running, let recognizer = recognizer else { return }
    generation += 1
    let gen = generation
    task?.cancel()
    let req = SFSpeechAudioBufferRecognitionRequest()
    req.shouldReportPartialResults = true
    req.requiresOnDeviceRecognition = true
    req.contextualStrings = ["Nessa", "Hi Nessa", "Hey Nessa"]
    if #available(iOS 16.0, *) { req.addsPunctuation = false }
    request = req
    WakeListener.log("round \(gen) started")
    task = recognizer.recognitionTask(with: req) { [weak self] result, error in
      DispatchQueue.main.async {
        guard let self = self, self.running, gen == self.generation else { return }
        if let result = result {
          let text = result.bestTranscription.formattedString
          WakeListener.log("heard[\(gen)]\(result.isFinal ? " final" : ""): \(text)")
          // The recogniser's other guesses too: "Nessa" is often the second guess
          // when the first is just "Hi".
          let guesses = [text] + result.transcriptions.dropFirst().prefix(4).map { $0.formattedString }
          let hit = guesses.first { WakeListener.afterPhrase($0) != nil } ?? text
          if hit != text { WakeListener.log("matched alternative: \(hit)") }
          self.heard(hit, final: result.isFinal)
          if result.isFinal { self.restartSoon() }
        } else if let error = error {
          WakeListener.log("round \(gen) error: \(error.localizedDescription)")
          self.restartSoon(delay: 1.0)
        }
      }
    }
    restartTimer?.invalidate()
    restartTimer = Timer.scheduledTimer(withTimeInterval: 50, repeats: false) { [weak self] _ in
      self?.restartSoon()
    }
  }

  private func restartSoon(delay: Double = 0.2) {
    DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
      guard let self = self, self.running, self.pendingAfter == nil else { return }
      self.request?.endAudio()
      self.beginTask()
    }
  }

  /// Text after the wake phrase, or nil when the phrase was not said.
  /// "hi / hey / hello / hay / high" then a Nessa-like word, with any punctuation between.
  private static let wakeRegex = try! NSRegularExpression(
    pattern: "\\b(hi|hey|hello|hay|high|hiya|hai)\\b[\\s,.!]*(nessa|nesa|nessah|neesa|nisa|nasa|ness|nessie|nesta|nestor|nessa's|vanessa|anessa|messa|ness a|nest a|[nvlm][aeiouy]{1,2}s{1,2}[aeiouy]{0,2}h?)\\b",
    options: [.caseInsensitive])

  static func afterPhrase(_ text: String) -> String? {
    let ns = text as NSString
    let matches = wakeRegex.matches(in: text, range: NSRange(location: 0, length: ns.length))
    guard let m = matches.last else { return nil }
    let tail = ns.substring(from: m.range.location + m.range.length)
    return tail.trimmingCharacters(in: CharacterSet(charactersIn: " ,.!?"))
  }

  /// Last lines of what the listener did, in the app's Documents (wake.log), for diagnosis.
  static func log(_ line: String) {
    NSLog("[NessaWake] \(line)")
    guard let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
    let url = dir.appendingPathComponent("wake.log")
    let stamp = ISO8601DateFormatter().string(from: Date())
    var lines = ((try? String(contentsOf: url, encoding: .utf8)) ?? "").split(separator: "\n").map(String.init)
    lines.append("\(stamp) \(line)")
    if lines.count > 300 { lines.removeFirst(lines.count - 300) }
    try? lines.joined(separator: "\n").write(to: url, atomically: true, encoding: .utf8)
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
      WakeListener.log("WAKE: \(q)")
      self.stop()
      self.onWake?(q)
    }
  }
}
