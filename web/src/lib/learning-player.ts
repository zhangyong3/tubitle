type VideoTarget = { videoId: string; startSeconds: number; endSeconds?: number };

export interface StudyPlayer {
  cueVideoById(target: VideoTarget): void;
  loadVideoById(target: VideoTarget): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  getPlayerState(): number;
  getCurrentTime(): number;
  getPlaybackRate(): number;
  getAvailablePlaybackRates(): number[];
  setPlaybackRate(rate: number): void;
  destroy(): void;
}
// Keep one player for the whole study session, including video changes.
export class StudyPlayback {
  private videoId = '';
  private startSeconds = 0;
  private clipStarted = false;
  private clipFinished = false;
  constructor(private player: StudyPlayer) {}
  pause() { this.player.pauseVideo(); }
  checkClipEnd(endSeconds: number) {
    if (!this.videoId || this.clipFinished) return false;
    const state = this.player.getPlayerState();
    if (state !== 0 && state !== 1) return false;
    const seconds = this.player.getCurrentTime();
    if (state === 1 && seconds >= this.startSeconds - 1 && seconds < endSeconds) {
      this.clipStarted = true;
    }
    // A seek can briefly report the preceding record's time and state.
    if (!this.clipStarted || (state === 1 && !(seconds >= endSeconds))) return false;
    this.clipFinished = true;
    if (state === 1) this.pause();
    return true;
  }
  changeRate(direction: -1 | 0 | 1) {
    const rates = [...this.player.getAvailablePlaybackRates()].sort((a, b) => a - b);
    const current = this.player.getPlaybackRate();
    const rate = direction === 0 ? rates.find(value => value === 1)
      : direction < 0 ? rates.filter(value => value < current).at(-1)
      : rates.find(value => value > current);
    if (rate !== undefined) this.player.setPlaybackRate(rate);
  }
  toggle() {
    const state = this.player.getPlayerState();
    if (state === 1 || state === 3) this.player.pauseVideo();
    else this.player.playVideo();
  }
  replayEarlier(seconds: number) {
    if (this.videoId) this.select(this.videoId, Math.max(0, this.startSeconds - seconds), true);
  }
  select(videoId: string, seconds: number, play: boolean, endSeconds?: number) {
    this.startSeconds = seconds;
    this.clipStarted = false;
    this.clipFinished = false;
    if (!videoId) { this.videoId = ''; this.pause(); return; }
    if (videoId !== this.videoId || endSeconds !== undefined) {
      const target = { videoId, startSeconds: seconds, ...(endSeconds === undefined ? {} : { endSeconds }) };
      if (play) this.player.loadVideoById(target);
      else this.player.cueVideoById(target);
      this.videoId = videoId;
    } else {
      if (!play) this.pause();
      this.player.seekTo(seconds, true);
      if (play) this.player.playVideo();
    }
  }
}
