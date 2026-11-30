package expo.modules.nessawake

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * "Hi Nessa" on Android. Listens in short rounds with the system recogniser (on-device where
 * the phone has one, Android 13+; otherwise "prefer offline"), restarting after each round.
 * When a round contains the wake phrase, whatever followed it is sent to JS as `onWake`.
 * Started only while a patient dashboard is open and the assistant is closed.
 */
class NessaWakeModule : Module() {
  private var recognizer: SpeechRecognizer? = null
  private var running = false
  private val main = Handler(Looper.getMainLooper())

  private val phrases = listOf("hi nessa", "hey nessa", "hi nesa", "hey nesa", "hi vanessa", "hey vanessa",
    "hi nisa", "hey nisa", "hello nessa", "hi neesa", "hi nessah")

  override fun definition() = ModuleDefinition {
    Name("NessaWake")
    Events("onWake")

    Function("wakeSupported") {
      val ctx = appContext.reactContext ?: return@Function false
      SpeechRecognizer.isRecognitionAvailable(ctx)
    }

    AsyncFunction("requestWakePermission") { promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.RECORD_AUDIO)
    }

    AsyncFunction("startWake") {
      if (!running) {
        running = true
        listen()
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopWake") {
      stopAll()
    }.runOnQueue(Queues.MAIN)

    OnDestroy { main.post { stopAll() } }
  }

  private fun stopAll() {
    running = false
    main.removeCallbacksAndMessages(null)
    recognizer?.let { try { it.cancel(); it.destroy() } catch (_: Exception) {} }
    recognizer = null
  }

  private fun afterPhrase(text: String): String? {
    val lower = text.lowercase()
    var bestIdx = -1
    var bestLen = 0
    for (p in phrases) {
      val i = lower.lastIndexOf(p)
      if (i > bestIdx) { bestIdx = i; bestLen = p.length }
    }
    if (bestIdx < 0) return null
    return text.substring(bestIdx + bestLen).trim(' ', ',', '.', '!', '?')
  }

  private fun restartSoon(delayMs: Long = 300) {
    if (!running) return
    main.postDelayed({ if (running) listen() }, delayMs)
  }

  private fun listen() {
    val ctx = appContext.reactContext ?: return
    recognizer?.let { try { it.destroy() } catch (_: Exception) {} }
    val r = if (Build.VERSION.SDK_INT >= 33 && SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx)) {
      SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx)
    } else {
      SpeechRecognizer.createSpeechRecognizer(ctx)
    }
    recognizer = r
    r.setRecognitionListener(object : RecognitionListener {
      override fun onReadyForSpeech(params: Bundle?) {}
      override fun onBeginningOfSpeech() {}
      override fun onRmsChanged(rmsdB: Float) {}
      override fun onBufferReceived(buffer: ByteArray?) {}
      override fun onEndOfSpeech() {}
      override fun onPartialResults(partialResults: Bundle?) {}
      override fun onEvent(eventType: Int, params: Bundle?) {}
      override fun onError(error: Int) {
        // No match / silence / busy: just listen again. Permission errors stop for good.
        if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) { stopAll(); return }
        restartSoon(if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY) 1000 else 300)
      }
      override fun onResults(results: Bundle?) {
        val heard = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: arrayListOf()
        val hit = heard.firstNotNullOfOrNull { afterPhrase(it) }
        if (hit != null && running) {
          stopAll()
          sendEvent("onWake", mapOf("text" to hit))
          return
        }
        restartSoon()
      }
    })
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US")
      putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
      putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
      putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
      putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L)
    }
    try { r.startListening(intent) } catch (_: Exception) { restartSoon(1000) }
  }
}
