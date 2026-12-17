/** Tiny procedural engine + wind sound. No audio downloads; works after one user gesture. */
export class EngineAudio {
  ctx: AudioContext | null = null
  master!: GainNode
  started = false
  muted = false
  private osc: OscillatorNode[] = []
  private oscGains: GainNode[] = []
  private lp!: BiquadFilterNode
  private engGain!: GainNode
  private noiseGain!: GainNode
  private noiseSrc!: AudioBufferSourceNode

  async start() {
    if (this.started) { await this.ctx?.resume(); return }
    const AC: typeof AudioContext = (window as unknown as { AudioContext: typeof AudioContext }).AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC(); this.ctx = ctx
    this.master = ctx.createGain(); this.master.gain.value = 0.0001; this.master.connect(ctx.destination)

    // 6-cylinder-ish firing hum: harmonics of rpm-based fundamental.
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 700; this.lp.Q.value = 0.6
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0.0
    this.lp.connect(this.engGain); this.engGain.connect(this.master)
    const freqs = [1, 2, 3, 4.5]
    const types: OscillatorType[] = ['sawtooth', 'square', 'sawtooth', 'triangle']
    const levels = [0.5, 0.24, 0.18, 0.1]
    for (let i = 0; i < 4; i++) {
      const o = ctx.createOscillator(); o.type = types[i]; o.frequency.value = 40 * freqs[i]
      const g = ctx.createGain(); g.gain.value = levels[i]
      o.connect(g); g.connect(this.lp); o.start()
      this.osc.push(o); this.oscGains.push(g)
    }
    // Wind/tyre rumble: band-passed noise.
    const len = ctx.sampleRate * 2
    const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0)
    let seed = 1234567
    for (let i = 0; i < len; i++) { seed = (seed * 16807) % 2147483647; d[i] = (seed / 2147483647) * 2 - 1 }
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.7
    this.noiseGain = ctx.createGain(); this.noiseGain.gain.value = 0
    noise.connect(bp); bp.connect(this.noiseGain); this.noiseGain.connect(this.master); noise.start()
    this.noiseSrc = noise
    this.started = true
    this.master.gain.linearRampToValueAtTime(this.muted ? 0 : 0.34, ctx.currentTime + 0.35)
    await ctx.resume()
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.ctx) this.master.gain.linearRampToValueAtTime(m ? 0 : 0.34, this.ctx.currentTime + 0.08)
  }

  /** rpm 800..7000; throttle 0..1; speed m/s. Call every frame. */
  update(rpm: number, throttle: number, speed: number, dt: number, on: boolean) {
    if (!this.started || !this.ctx) return
    const t = this.ctx.currentTime
    const f0 = (rpm / 60) * 2.0 // firing fundamental, ~27 Hz at 800 rpm
    for (let i = 0; i < this.osc.length; i++) {
      const mult = [1, 2, 3, 4.5][i]
      const target = on ? f0 * mult : 0.0001
      this.osc[i].frequency.setTargetAtTime(Math.max(1, target), t, 0.025 + i * 0.008)
    }
    this.lp.frequency.setTargetAtTime(on ? 460 + throttle * 1400 + rpm * 0.11 : 300, t, 0.05)
    const vol = on ? (0.22 + 0.5 * throttle + Math.min(1, rpm / 6500) * 0.28) : 0.0
    this.engGain.gain.setTargetAtTime(vol, t, 0.09)
    const wind = on ? Math.min(0.38, Math.pow(Math.abs(speed) / 80, 1.4) * 0.5) : 0
    this.noiseGain.gain.setTargetAtTime(wind, t, 0.12)
    void dt
  }

  dispose() {
    try { this.osc.forEach((o) => o.stop()); this.noiseSrc?.stop(); this.ctx?.close() } catch { /* noop */ }
    this.started = false
  }
}
