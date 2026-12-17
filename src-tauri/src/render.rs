//! PNG і PDF. Тимчасове вікно sheet.html верстає той самий бланк, що й перегляд (аркуш 794 px), а знімок робить
//! сам рушій WebView2 через протокол DevTools: Page.captureScreenshot (удвічі більший) і Page.printToPDF.
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::{only, state, Res};

const W: f64 = 794.0;
const H: f64 = 1123.0;
const SCALE: f64 = 2.0;
const TIMEOUT: Duration = Duration::from_secs(30);
static NEXT: AtomicU64 = AtomicU64::new(1);

/// kind: png | pdf → список base64 (PNG — по аркушу, PDF — один файл).
#[tauri::command]
pub async fn render(window: WebviewWindow, app: AppHandle, kind: String, doc: Value) -> Res<Vec<String>> {
    only(&window, "core")?;
    let label = format!("sheet-{}", NEXT.fetch_add(1, Ordering::Relaxed));
    let (ready_tx, ready_rx) = tokio::sync::oneshot::channel();
    state(&app).sheets.lock().unwrap().insert(format!("{label}:ready"), ready_tx);
    let (drawn_tx, drawn_rx) = tokio::sync::oneshot::channel();
    state(&app).sheets.lock().unwrap().insert(format!("{label}:drawn"), drawn_tx);
    // Вікно поза екраном: невидимі вікна WebView2 не малює, а це людина не побачить
    let sheet = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("sheet.html".into()))
        .title("Бланк")
        .inner_size(W, H)
        .position(-32000.0, -32000.0)
        .decorations(false)
        .skip_taskbar(true)
        .focused(false)
        .resizable(false)
        .visible(true)
        .on_navigation(crate::system::own_page)
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
        .build();
    let sheet = match sheet {
        Ok(s) => s,
        Err(e) => {
            state(&app).sheets.lock().unwrap().retain(|k, _| !k.starts_with(&format!("{label}:")));
            return Err(e.to_string());
        }
    };
    let out = tokio::time::timeout(TIMEOUT, async {
        ready_rx.await.map_err(|_| "бланк не відкрився".to_string())?;
        // Масштаб екрана Windows (125 %, 150 %) не має міняти розмір знімка: рівно 1588×2246 за SCALE = 2
        cdp(&sheet, "Emulation.setDeviceMetricsOverride", json!({ "width": W, "height": H, "deviceScaleFactor": 1, "mobile": false })).await?;
        sheet.emit_to(&label, "draw", &doc).map_err(|e| e.to_string())?;
        let drawn: Value = drawn_rx.await.map_err(|_| "бланк не сформувався".to_string())?;
        let ys: Vec<f64> = drawn["ys"].as_array().map(|a| a.iter().filter_map(|v| v.as_f64()).collect()).unwrap_or_default();
        if ys.is_empty() {
            return Err("Не вдалося сформувати бланк.".to_string());
        }
        if kind == "pdf" {
            let r = cdp(&sheet, "Page.printToPDF", json!({ "printBackground": true, "preferCSSPageSize": true, "marginTop": 0, "marginBottom": 0, "marginLeft": 0, "marginRight": 0 })).await?;
            return Ok(vec![r["data"].as_str().unwrap_or_default().to_string()]);
        }
        let mut pages = vec![];
        for y in ys {
            let r = cdp(&sheet, "Page.captureScreenshot", json!({ "format": "png", "captureBeyondViewport": true, "clip": { "x": 0, "y": y, "width": W, "height": H, "scale": SCALE } })).await?;
            pages.push(r["data"].as_str().unwrap_or_default().to_string());
        }
        Ok(pages)
    })
    .await;
    let st = state(&app);
    st.sheets.lock().unwrap().retain(|k, _| !k.starts_with(&format!("{label}:")));
    let _ = sheet.destroy();
    match out {
        Ok(r) => r,
        Err(_) => Err("бланк не сформувався вчасно, спробуйте ще раз".into()),
    }
}

#[tauri::command]
pub fn sheet_ready(window: WebviewWindow, app: AppHandle) -> Res<()> {
    if !window.label().starts_with("sheet-") {
        return only(&window, "sheet");
    }
    if let Some(tx) = state(&app).sheets.lock().unwrap().remove(&format!("{}:ready", window.label())) {
        let _ = tx.send(Value::Null);
    }
    Ok(())
}

/// ys — де на сторінці починається кожен аркуш (px).
#[tauri::command]
pub fn sheet_drawn(window: WebviewWindow, app: AppHandle, ys: Vec<f64>) -> Res<()> {
    if !window.label().starts_with("sheet-") {
        return only(&window, "sheet");
    }
    if let Some(tx) = state(&app).sheets.lock().unwrap().remove(&format!("{}:drawn", window.label())) {
        let _ = tx.send(json!({ "ys": ys }));
    }
    Ok(())
}

#[cfg(windows)]
async fn cdp(win: &WebviewWindow, method: &'static str, params: Value) -> Res<Value> {
    use webview2_com::CallDevToolsProtocolMethodCompletedHandler;
    use windows::core::HSTRING;
    let (tx, rx) = tokio::sync::oneshot::channel::<Res<String>>();
    let params = params.to_string();
    win.with_webview(move |pw| unsafe {
        let tx = std::sync::Mutex::new(Some(tx));
        let send = move |r: Res<String>| {
            if let Some(tx) = tx.lock().unwrap().take() {
                let _ = tx.send(r);
            }
        };
        let core = match pw.controller().CoreWebView2() {
            Ok(c) => c,
            Err(e) => return send(Err(e.to_string())),
        };
        let send2 = std::sync::Arc::new(std::sync::Mutex::new(Some(send)));
        let s3 = send2.clone();
        let handler = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |res, json| {
            if let Some(f) = s3.lock().unwrap().take() {
                f(res.map(|_| json).map_err(|e| e.to_string()));
            }
            Ok(())
        }));
        if let Err(e) = core.CallDevToolsProtocolMethod(&HSTRING::from(method), &HSTRING::from(params), &handler) {
            if let Some(f) = send2.lock().unwrap().take() {
                f(Err(e.to_string()));
            }
        }
    })
    .map_err(|e| e.to_string())?;
    let text = rx.await.map_err(|_| "рушій не відповів".to_string())??;
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

#[cfg(not(windows))]
async fn cdp(_win: &WebviewWindow, _method: &'static str, _params: Value) -> Res<Value> {
    Err("PNG і PDF — лише у Windows".into())
}
