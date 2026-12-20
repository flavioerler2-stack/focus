package com.focus.speech

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class StartArgs {
    var lang: String = "it-IT"
}

/**
 * Dettatura con il riconoscimento vocale di Android.
 * `start` ascolta una frase: manda il testo parziale con l'evento "partial"
 * e restituisce il testo finale. Il JavaScript la riavvia finché il microfono è acceso.
 */
@TauriPlugin
class SpeechPlugin(private val activity: Activity) : Plugin(activity) {
    private var recognizer: SpeechRecognizer? = null
    private var pending: Invoke? = null

    private fun finish(text: String?, error: String?) {
        val inv = pending ?: return
        pending = null
        if (error != null) inv.reject(error)
        else {
            val ret = JSObject()
            ret.put("text", text ?: "")
            inv.resolve(ret)
        }
    }

    @Command
    fun start(invoke: Invoke) {
        val args = invoke.parseArgs(StartArgs::class.java)
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.RECORD_AUDIO), 4711)
            invoke.reject("permission")
            return
        }
        if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
            invoke.reject("unavailable")
            return
        }
        activity.runOnUiThread {
            finish(null, "cancelled")
            recognizer?.destroy()
            val r = SpeechRecognizer.createSpeechRecognizer(activity)
            recognizer = r
            pending = invoke
            r.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    val o = JSObject()
                    o.put("state", "listening")
                    trigger("state", o)
                }
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onEvent(eventType: Int, params: Bundle?) {}

                override fun onPartialResults(partialResults: Bundle?) {
                    val text = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: return
                    val o = JSObject()
                    o.put("text", text)
                    trigger("partial", o)
                }

                override fun onResults(results: Bundle?) {
                    finish(results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull(), null)
                }

                override fun onError(error: Int) {
                    when (error) {
                        // Silenzio o niente di riconosciuto: non è un errore, si riprova.
                        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> finish("", null)
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> finish(null, "permission")
                        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> finish(null, "network")
                        else -> finish(null, "error:$error")
                    }
                }
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, args.lang)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, activity.packageName)
            }
            r.startListening(intent)
        }
    }

    @Command
    fun stop(invoke: Invoke) {
        activity.runOnUiThread { recognizer?.stopListening() }
        invoke.resolve()
    }
}
