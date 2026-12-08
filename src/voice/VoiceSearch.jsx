import VoiceInputButton from '../components/VoiceInputButton.jsx'

const clean = (text) => String(text || '').trim().replace(/[.۔?!،,]+$/, '')

/** A search box with a mic inside it. onValue(text) receives typed or spoken text. */
export default function VoiceSearch({ value, onValue, ...inputProps }) {
  return (
    <span className="ga-vsearch">
      <input type="search" value={value} onChange={(event) => onValue(event.target.value)} {...inputProps} />
      {inputProps.disabled ? null : <VoiceInputButton compact fixedLang="en-US" label="Search by voice" onText={(text) => onValue(clean(text))} />}
    </span>
  )
}
