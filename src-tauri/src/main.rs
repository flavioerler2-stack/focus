// Nasconde la finestra della console nelle build di release su Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    focus_lib::run()
}
