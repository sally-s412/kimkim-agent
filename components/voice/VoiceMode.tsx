'use client'
import { useChat } from '@ai-sdk/react'
import { isToolUIPart } from 'ai'
import { Keyboard, Mic, MicOff, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { textOf, troubleIn, useApp, type KimChat } from '@/lib/client/app'
import { canListen, canSpeak, hear, Speaker, spoken, unlockSpeech, vietnameseVoice } from '@/lib/client/speech'
import type { KimMessage } from '@/lib/shared/types'
import { trouble } from '../chat/trouble'
import { Kim, type KimHandle, type Mood } from '../kim/Kim'

type Phase = 'opening' | 'listening' | 'thinking' | 'speaking' | 'resting' | 'denied' | 'deaf' | 'trouble'
type Props = { chat: KimChat; part: string; onSend(text: string): Promise<void>; onStop(): Promise<void>; onClose(): void }

/** Every state shown here comes from a real event: the recogniser started, the model answered, a sentence began. */
export function VoiceMode({ chat, part, onSend, onStop, onClose }: Props) {
  const { messages, status, error } = useChat<KimMessage>({ chat, throttle: 60 })
  const { ai } = useApp()
  const [phase, setPhase] = useState<Phase>('opening')
  const [heard, setHeard] = useState('')
  const [muted, setMuted] = useState(false)
  const [talking, setTalking] = useState(false)
  const [mute, setMute] = useState(false)
  const kim = useRef<KimHandle>(null)
  const mic = useRef<ReturnType<typeof hear> | null>(null)
  const speaker = useRef<Speaker | null>(null)
  const answering = useRef<string | null>(null)
  const quiet = useRef(0)
  const state = useRef({ muted, onSend, alive: true })
  useEffect(() => { state.current.muted = muted; state.current.onSend = onSend }, [muted, onSend])

  const listen = useCallback(() => {
    if (!state.current.alive) return
    if (state.current.muted) return setPhase('resting')
    mic.current?.cancel()
    setHeard('')
    setPhase('opening')
    mic.current = hear({
      start: () => setPhase('listening'),
      sound: () => kim.current?.react('sound'),
      words: setHeard,
      end: (text, err) => {
        if (!state.current.alive) return
        if (text) {
          quiet.current = 0
          setPhase('thinking')
          answering.current = 'next'
          void state.current.onSend(text)
        } else if (err === 'denied') setPhase('denied')
        else if (err === 'unavailable') setPhase('deaf')
        else if (++quiet.current < 2) listen()
        else setPhase('resting')
      },
    })
  }, [])

  useEffect(() => {
    state.current.alive = true
    unlockSpeech()
    if (canListen()) listen()
    else setPhase('deaf')
    const box = state.current
    return () => {
      box.alive = false
      mic.current?.cancel()
      speaker.current?.stop()
    }
  }, [listen])

  // Follow the reply as it is written and speak each finished sentence.
  const reply = messages.at(-1)?.role === 'assistant' ? messages.at(-1)! : undefined
  useEffect(() => {
    if (!answering.current) return
    if (status === 'error') {
      answering.current = null
      speaker.current?.stop()
      setPhase('trouble')
      return
    }
    if (!reply) return
    const text = textOf(reply)
    const done = status === 'ready'
    void (async () => {
      if (answering.current === 'next') {
        if (!text && !done) return
        answering.current = reply.id
        const v = await vietnameseVoice()
        if (!state.current.alive) return
        if (!v || !canSpeak()) { setMute(true); return }
        speaker.current = new Speaker(
          {
            talking: (on) => { setTalking(on); if (on) setPhase('speaking') },
            done: () => { answering.current = null; if (state.current.alive) listen() },
          },
          v,
        )
      }
      if (answering.current === reply.id && speaker.current) speaker.current.feed(textOf(chat.messages.at(-1)!), chat.status === 'ready')
    })()
  }, [reply, status, listen, chat])
  // Without a Vietnamese voice Kim answers in writing, and waits for you to finish reading.
  useEffect(() => {
    if (mute && status === 'ready' && answering.current && answering.current !== 'next') {
      answering.current = null
      setPhase('resting')
    }
  }, [mute, status])

  const tap = async () => {
    kim.current?.react('touch')
    if (phase === 'listening') return mic.current?.stop()
    if (phase === 'speaking' || phase === 'thinking') {
      speaker.current?.stop()
      answering.current = null
      setTalking(false)
      if (chat.status === 'streaming' || chat.status === 'submitted') await onStop()
      return listen()
    }
    if (phase === 'opening') return
    unlockSpeech()
    quiet.current = 0
    if (muted) { setMuted(false); state.current.muted = false }
    listen()
  }
  const toggle = () => {
    const next = !muted
    setMuted(next)
    state.current.muted = next
    if (next && (phase === 'listening' || phase === 'opening')) { mic.current?.cancel(); setPhase('resting') }
    if (!next && phase === 'resting') listen()
  }
  const mood: Mood =
    phase === 'listening' ? 'listening' : phase === 'thinking' ? 'thinking' : phase === 'speaking' ? 'speaking'
    : phase === 'trouble' || phase === 'denied' || phase === 'deaf' ? 'error' : phase === 'resting' && !mute ? 'sleepy' : 'idle'
  const bad = trouble(troubleIn(error), ai)
  const said =
    phase === 'opening' ? 'Đang mở micro' : phase === 'listening' ? 'Kim đang nghe' : phase === 'thinking' ? 'Kim đang nghĩ' : phase === 'speaking' ? 'Chạm vào Kim để ngắt lời'
    : phase === 'resting' ? (muted ? 'Micro đang tắt' : 'Chạm vào Kim để nói tiếp') : phase === 'trouble' ? 'Chạm vào Kim để thử lại' : ''
  const words =
    phase === 'denied' ? 'Kim chưa được phép dùng micro. Hãy cho phép trong cài đặt trang web rồi chạm vào Kim.'
    : phase === 'deaf' ? 'Ở đây Kim chưa nghe được. Mở KimKim bằng Safari hoặc Chrome để nói chuyện, hoặc gõ chữ cho Kim.'
    : phase === 'trouble' ? bad.text
    : phase === 'speaking' || (mute && reply && phase !== 'listening' && phase !== 'opening' && !heard) || (phase === 'resting' && mute) ? spoken(reply ? textOf(reply) : '') : heard
  const cards = reply?.parts.some((p) => isToolUIPart(p) && p.state === 'output-available' && phase !== 'listening')
  return (
    <div className="voice studio" data-part={part} data-phase={phase} role="dialog" aria-modal="true" aria-label="Trò chuyện bằng giọng nói">
      <button className="icon voice-close" onClick={onClose} aria-label="Kết thúc" autoFocus><X /></button>
      <div className="voice-words" aria-live="polite">
        <p className={words.length > 130 ? 'long' : ''}>{words || (phase === 'listening' ? 'Bạn cứ nói đi.' : '')}</p>
        {cards && <button className="link" onClick={onClose}>Xem trong cuộc trò chuyện</button>}
      </div>
      <button className="voice-kim" onClick={tap} aria-label={said || 'Kim'}><Kim ref={kim} mood={mood} talking={talking} /></button>
      <div className="voice-bar">
        <button className="round" onClick={toggle} aria-pressed={muted} aria-label={muted ? 'Bật micro' : 'Tắt micro'}>{muted ? <MicOff /> : <Mic />}</button>
        <p role="status">{said}</p>
        <button className="round" onClick={onClose} aria-label="Chuyển sang gõ chữ"><Keyboard /></button>
      </div>
      {mute && <p className="voice-note">Máy này chưa có giọng đọc tiếng Việt nên Kim trả lời bằng chữ.</p>}
    </div>
  )
}
