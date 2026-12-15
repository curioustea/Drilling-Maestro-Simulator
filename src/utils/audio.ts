/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GAME_FEATURES } from '../config/features';

class DrillingAudioEngine {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = true; // Audio disabled by default per user request

  // Sound nodes
  private motorOsc: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;

  private pumpOsc: OscillatorNode | null = null;
  private pumpGain: GainNode | null = null;

  private drillNoiseNode: AudioBufferSourceNode | null = null;
  private drillNoiseGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private alarmOsc: OscillatorNode | null = null;
  private alarmGain: GainNode | null = null;

  private isRunning: boolean = false;

  public init() {
    if (!GAME_FEATURES.audio || this.ctx) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
    } catch {
      // AudioContext not supported
    }
  }

  public toggleMute(): boolean {
    if (!GAME_FEATURES.audio) return true;
    this.isMuted = !this.isMuted;
    if (this.isMuted) {
      this.silenceAll();
    }
    return this.isMuted;
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  private createNoiseBuffer() {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0.0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      // Brown/Pink filtered noise for rock grinding
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 3.5;
    }
    this.noiseBuffer = buffer;
  }

  public startContinuousSounds() {
    if (!this.ctx || this.isRunning || this.isMuted) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    // 1. Motor hum
    this.motorOsc = this.ctx.createOscillator();
    this.motorOsc.type = 'sawtooth';
    this.motorOsc.frequency.setValueAtTime(45, this.ctx.currentTime);

    const motorFilter = this.ctx.createBiquadFilter();
    motorFilter.type = 'lowpass';
    motorFilter.frequency.setValueAtTime(120, this.ctx.currentTime);

    this.motorGain = this.ctx.createGain();
    this.motorGain.gain.setValueAtTime(0.01, this.ctx.currentTime);

    this.motorOsc.connect(motorFilter);
    motorFilter.connect(this.motorGain);
    this.motorGain.connect(this.ctx.destination);
    this.motorOsc.start();

    // 2. Mud pump rhythm
    this.pumpOsc = this.ctx.createOscillator();
    this.pumpOsc.type = 'triangle';
    this.pumpOsc.frequency.setValueAtTime(30, this.ctx.currentTime);

    this.pumpGain = this.ctx.createGain();
    this.pumpGain.gain.setValueAtTime(0.01, this.ctx.currentTime);

    this.pumpOsc.connect(this.pumpGain);
    this.pumpGain.connect(this.ctx.destination);
    this.pumpOsc.start();

    // 3. Rock grinding noise
    if (this.noiseBuffer) {
      this.drillNoiseNode = this.ctx.createBufferSource();
      this.drillNoiseNode.buffer = this.noiseBuffer;
      this.drillNoiseNode.loop = true;

      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(320, this.ctx.currentTime);
      noiseFilter.Q.setValueAtTime(1.5, this.ctx.currentTime);

      this.drillNoiseGain = this.ctx.createGain();
      this.drillNoiseGain.gain.setValueAtTime(0.0, this.ctx.currentTime);

      this.drillNoiseNode.connect(noiseFilter);
      noiseFilter.connect(this.drillNoiseGain);
      this.drillNoiseGain.connect(this.ctx.destination);
      this.drillNoiseNode.start();
    }

    this.isRunning = true;
  }

  public updateDrillingAudio(rpm: number, flowRate: number, rop: number, wob: number, hasKick: boolean) {
    if (!this.ctx || this.isMuted) return;
    if (!this.isRunning) {
      this.startContinuousSounds();
    }

    const t = this.ctx.currentTime;

    // Modulate Motor
    if (this.motorOsc && this.motorGain) {
      const targetFreq = 35 + (rpm / 160) * 85;
      const targetGain = rpm > 5 ? 0.04 + (wob / 30) * 0.05 : 0.005;
      this.motorOsc.frequency.setTargetAtTime(targetFreq, t, 0.1);
      this.motorGain.gain.setTargetAtTime(targetGain, t, 0.1);
    }

    // Modulate Mud Pump
    if (this.pumpOsc && this.pumpGain) {
      const pumpFreq = 20 + (flowRate / 55) * 40;
      const pumpGain = flowRate > 2 ? 0.03 + (flowRate / 55) * 0.04 : 0.0;
      this.pumpOsc.frequency.setTargetAtTime(pumpFreq, t, 0.1);
      this.pumpGain.gain.setTargetAtTime(pumpGain, t, 0.1);
    }

    // Modulate Rock Grinding
    if (this.drillNoiseGain) {
      const grindGain = (rop > 0.5 && wob > 1) ? Math.min(0.08, (rop / 45) * 0.07 + (wob / 30) * 0.03) : 0.0;
      this.drillNoiseGain.gain.setTargetAtTime(grindGain, t, 0.1);
    }

    // Handle Alarm siren for Kick
    if (hasKick) {
      this.startKickAlarm();
    } else {
      this.stopKickAlarm();
    }
  }

  private startKickAlarm() {
    if (!this.ctx || this.isMuted || this.alarmOsc) return;
    const t = this.ctx.currentTime;
    this.alarmOsc = this.ctx.createOscillator();
    this.alarmOsc.type = 'sawtooth';
    this.alarmOsc.frequency.setValueAtTime(650, t);

    // LFO modulation for siren
    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(2.5, t);

    const lfoGain = this.ctx.createGain();
    lfoGain.gain.setValueAtTime(250, t);
    lfo.connect(lfoGain);
    lfoGain.connect(this.alarmOsc.frequency);
    lfo.start();

    this.alarmGain = this.ctx.createGain();
    this.alarmGain.gain.setValueAtTime(0.08, t);

    this.alarmOsc.connect(this.alarmGain);
    this.alarmGain.connect(this.ctx.destination);
    this.alarmOsc.start();
  }

  private stopKickAlarm() {
    if (this.alarmOsc && this.alarmGain && this.ctx) {
      try {
        this.alarmGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
        setTimeout(() => {
          if (this.alarmOsc) {
            this.alarmOsc.stop();
            this.alarmOsc.disconnect();
            this.alarmOsc = null;
          }
        }, 100);
      } catch {
        this.alarmOsc = null;
      }
    }
  }

  public playChime(success: boolean = true) {
    if (!this.ctx || this.isMuted) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(success ? 587.33 : 220, t); // D5 or A3
      if (success) {
        osc.frequency.exponentialRampToValueAtTime(880, t + 0.2); // A5
      } else {
        osc.frequency.exponentialRampToValueAtTime(140, t + 0.3);
      }
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    } catch {
      // ignore
    }
  }

  public silenceAll() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.motorGain) this.motorGain.gain.setValueAtTime(0, t);
    if (this.pumpGain) this.pumpGain.gain.setValueAtTime(0, t);
    if (this.drillNoiseGain) this.drillNoiseGain.gain.setValueAtTime(0, t);
    this.stopKickAlarm();
  }
}

export const drillingAudio = new DrillingAudioEngine();
