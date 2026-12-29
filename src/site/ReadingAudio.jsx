import { useSite } from './SiteContext.js'
import { useImperativeHandle, useRef, useState } from 'react'
import { Pause, Play, X } from 'lucide-react'
import { trackReaderUse } from '../lib/analytics.js'

function minutes(seconds) {
  const value = Math.round(seconds)
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0')
}

export default function ReadingAudio({ ref, edition, onProgress }) {
  const { tx } = useSite()
  const { audio, paragraphs } = edition.resources
  const node = useRef(null)
  const [range, setRange] = useState(null)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState(false)
  const pendingSeek = useRef(null)
  const startRequested = useRef(false)

  function seek(target) {
    setTime(target)
    if (node.current.readyState > 0) node.current.currentTime = target
    else pendingSeek.current = target
  }
  function toggle(id) {
    const el = node.current
    if (!error && range?.id === id && !el.paused) {
      el.pause()
      return
    }
    const timing = id === 'all' ? { start: 0, end: audio.duration } : paragraphs[id]?.audio
    if (!timing) return
    // preload is a browser hint; attach the source only on a playback gesture.
    if (!el.getAttribute('src')) el.src = audio.src
    if (error) el.load()
    if (range?.id !== id || el.currentTime >= timing.end - 0.02 || error) {
      setRange({ id, start: timing.start, end: timing.end })
      seek(timing.start)
    }
    setError(false)
    startRequested.current = true
    el.play().catch((e) => {
      if (e.name !== 'AbortError') setError(true)
    })
  }
  // Both the toolbar and the selected passage play on the same user gesture and audio element.
  useImperativeHandle(ref, () => ({ toggle }))

  function update() {
    const el = node.current
    if (!range || pendingSeek.current !== null) return
    const t = Math.min(range.end, Math.max(el.currentTime, range.start))
    setTime(t)
    if (el.currentTime >= range.end) el.pause()
    const current = edition.paragraphs.find((p) => paragraphs[p.id]?.audio?.end >= t)
    onProgress(el.paused ? null : { scope: range.id, paragraph: current?.id })
  }
  function close() {
    node.current.pause()
    startRequested.current = false
    pendingSeek.current = null
    setRange(null)
    setPlaying(false)
    onProgress(null)
  }
  const number = range && edition.paragraphs.findIndex((p) => p.id === range.id) + 1
  return (
    <>
      <audio
        ref={node}
        preload="none"
        onLoadedMetadata={() => {
          if (pendingSeek.current !== null) {
            node.current.currentTime = pendingSeek.current
            pendingSeek.current = null
          }
        }}
        onTimeUpdate={update}
        onPlaying={() => {
          if (startRequested.current) trackReaderUse('audio_started', edition.id)
          startRequested.current = false
          setPlaying(true)
          update()
        }}
        onPause={() => {
          setPlaying(false)
          onProgress(null)
        }}
        onError={() => {
          setPlaying(false)
          setError(true)
          onProgress(null)
        }}
      />
      {range && (
        <div className="reading-player" role="group" aria-label={tx('經文朗讀', '经文朗读')}>
          <button
            type="button"
            aria-label={playing ? tx('暫停朗讀', '暂停朗读') : tx('播放朗讀', '播放朗读')}
            onClick={() => toggle(range.id)}
          >
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          {error ? (
            <span role="status">{tx('音訊載入失敗，請再按播放。', '音频加载失败，请再按播放。')}</span>
          ) : (
            <>
              <span>{range.id === 'all' ? (audio.format === 'annotated-full' ? tx('含註全文', '含注全文') : '全文') : '第 ' + number + ' 段'}</span>
              <input
                type="range"
                min="0"
                max={range.end - range.start}
                value={time - range.start}
                step="0.01"
                aria-label={tx('朗讀進度', '朗读进度')}
                aria-valuetext={minutes(time - range.start)}
                onChange={(e) => seek(range.start + Number(e.target.value))}
              />
              <small>
                {minutes(time - range.start)} / {minutes(range.end - range.start)}
              </small>
            </>
          )}
          <button type="button" aria-label={tx('結束朗讀', '结束朗读')} onClick={close}>
            <X size={17} />
          </button>
        </div>
      )}
    </>
  )
}
