// Talking to the Guardian Angel Android app (Expo + react-native-webview) from the website.
//
// The app tells the site what it can do by setting, before the page loads:
//   window.GA_APP_CAPS = { share: true, push: true, voice: true }
// Features are only offered in the app when their flag is set, so an older app never shows a button that does nothing.
//
// Messages the site sends (window.ReactNativeWebView.postMessage(JSON)):
//   { type: 'ga_share', title, text, url }        open Android's share sheet
//   { type: 'ga_push_register' }                  ask for notification permission and an Expo push token
//   { type: 'ga_voice_start', lang }              start speech recognition (lang: 'en-US' or 'ur-PK')
//   { type: 'ga_voice_stop' }
// Messages the app sends back (webview.postMessage / injectJavaScript dispatching a 'message' event):
//   { type: 'ga_push_token', token }              'ExponentPushToken[...]', or { type: 'ga_push_token', error }
//   { type: 'ga_voice_result', text, final }      partial and final transcripts
//   { type: 'ga_voice_end', error? }

export function isNativeApp() {
  return typeof window !== 'undefined' && Boolean(window.ReactNativeWebView?.postMessage)
}

export function appCan(feature) {
  if (!isNativeApp()) return false
  try {
    return Boolean(window.GA_APP_CAPS?.[feature])
  } catch {
    return false
  }
}

export function postToApp(payload) {
  if (!isNativeApp()) return false
  try {
    window.ReactNativeWebView.postMessage(JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

/** Listen for one message type from the app. Returns a function that stops listening. */
export function onAppMessage(type, handler) {
  if (typeof window === 'undefined') return () => {}
  const listener = (event) => {
    // react-native-webview delivers messages without an origin; ignore other windows.
    if (event?.origin && event.origin !== window.location.origin) return
    let data = event?.data
    try {
      data = typeof data === 'string' ? JSON.parse(data) : data
    } catch {
      return
    }
    if (data?.type === type) handler(data)
  }
  window.addEventListener('message', listener)
  document.addEventListener('message', listener)
  return () => {
    window.removeEventListener('message', listener)
    document.removeEventListener('message', listener)
  }
}

// Voice features added later (the site hides them until the app sets the matching flag):
//   GA_APP_CAPS.record  the app grants the page microphone access, so in-page recording (MediaRecorder) works
//   GA_APP_CAPS.tts     the app reads text aloud:
//     site -> app  { type: 'ga_speak', text, lang, rate }   { type: 'ga_speak_stop' }
//     app -> site  { type: 'ga_speak_end' }
