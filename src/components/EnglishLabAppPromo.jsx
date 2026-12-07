import { useState } from 'react'
import { ENGLISH_LAB_APP_URL } from '../siteConfig.js'
import { isNativeApp } from '../utils/nativeApp.js'

const DISMISS_KEY = 'ga-english-app-banner-dismissed'

function isAndroidBrowser() {
  if (typeof navigator === 'undefined' || isNativeApp()) return false
  return /Android/i.test(navigator.userAgent || '')
}

/** Card on the Guardian English Lab page: the same practice, in the CSS English Lab Android app. */
export function EnglishLabAppCard() {
  return (
    <section className="ge-app-card" aria-labelledby="ge-app-title">
      <div>
        <p className="ge-guide-kicker">Android app</p>
        <h3 id="ge-app-title">Practise on the go with CSS English Lab</h3>
        <p>
          Grammar, sentence correction, vocabulary and FPSC past paper questions in a free app. Practise a few minutes a
          day, wherever you are.
        </p>
      </div>
      <a className="ge-app-badge" href={ENGLISH_LAB_APP_URL} target="_blank" rel="noopener noreferrer" aria-label="Get CSS English Lab on Google Play">
        <img src="/google-play-badge.png" alt="" width="180" height="70" loading="lazy" />
      </a>
    </section>
  )
}

/** One-time banner for Android visitors on Guardian English pages. */
export function EnglishLabAppBanner() {
  const [show, setShow] = useState(() => {
    if (!isAndroidBrowser()) return false
    try {
      return localStorage.getItem(DISMISS_KEY) !== '1'
    } catch {
      return true
    }
  })
  if (!show) return null
  const dismiss = () => {
    setShow(false)
    try {
      localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // ignore
    }
  }
  return (
    <div className="ge-app-banner" role="region" aria-label="CSS English Lab app">
      <span>
        <strong>CSS English Lab</strong> is now on Google Play. Practise anywhere, free.
      </span>
      <a className="btn btn-primary" href={ENGLISH_LAB_APP_URL} target="_blank" rel="noopener noreferrer" onClick={dismiss}>
        Get the app
      </a>
      <button type="button" className="ge-app-banner-close" onClick={dismiss} aria-label="Dismiss">
        ×
      </button>
    </div>
  )
}
