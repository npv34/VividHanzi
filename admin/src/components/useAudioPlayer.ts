import { useEffect, useRef, useState } from 'react'

/** One sound at a time: `playing` is the id of what is heard now, so its button can show it; a new play stops the last. */
export function useAudioPlayer() {
  const [playing, setPlaying] = useState<string | null>(null)
  const audio = useRef<HTMLAudioElement>(undefined)
  useEffect(() => () => audio.current?.pause(), [])
  const stop = () => audio.current?.pause()
  const play = (id: string, url: string) => {
    audio.current?.pause()
    const player = new Audio(url)
    audio.current = player
    setPlaying(id)
    // The stopped player's pause arrives after the new one started: only the current one clears
    const done = () => audio.current === player && setPlaying(null)
    player.addEventListener('ended', done)
    player.addEventListener('pause', done)
    player.addEventListener('error', done)
    void player.play().catch(done)
  }
  return { playing, play, stop }
}
