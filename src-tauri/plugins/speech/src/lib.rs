//! Dettatura vocale: su Android usa il riconoscimento vocale del sistema (SpeechRecognizer).
//! I comandi `start` e `stop` sono gestiti direttamente dal codice Kotlin.
//! Sulle altre piattaforme il plugin non fa nulla (sul PC la dettatura non c'è).

use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("speech")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin("com.focus.speech", "SpeechPlugin")?;
            Ok(())
        })
        .build()
}
