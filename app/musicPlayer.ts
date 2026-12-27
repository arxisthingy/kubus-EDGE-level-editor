/**
 * Purpose: play the music chosen for the map.
 * State: owns the sound and which music it is.
 * Public API: MusicPlayer.
 */
import { fetchMusic } from "./apiClient.ts";
import { getElement } from "./dom.ts";

export class MusicPlayer {
  private readonly button = getElement("listen", HTMLButtonElement);
  private readonly sound = new Audio();
  private readonly showFailure: (message: string) => void;
  /** A file that arrives after another choice is dropped. */
  private wanted: number | null = null;
  private address = "";

  constructor(getMusic: () => number, showFailure: (message: string) => void) {
    this.showFailure = showFailure;
    this.sound.loop = true;
    this.button.addEventListener("click", () => {
      if (this.wanted === null) {
        void this.play(getMusic());
      } else {
        this.stop();
      }
    });
  }

  follow(music: number): void {
    if (this.wanted !== null && this.wanted !== music) {
      void this.play(music);
    }
  }

  stop(): void {
    this.wanted = null;
    this.sound.pause();
    this.showState();
  }

  private async play(music: number): Promise<void> {
    this.wanted = music;
    this.sound.pause();
    this.showState();
    try {
      const file = await fetchMusic(music);
      if (this.wanted !== music) {
        return;
      }
      URL.revokeObjectURL(this.address);
      this.address = URL.createObjectURL(file);
      this.sound.src = this.address;
      await this.sound.play();
    } catch (error) {
      // Another choice or a stop came in while this was starting.
      if (this.wanted !== music) {
        return;
      }
      console.error(error);
      this.stop();
      this.showFailure((error as Error).message);
    }
  }

  private showState(): void {
    const isOn = this.wanted !== null;
    this.button.textContent = "Listen";
    if (isOn) {
      this.button.textContent = "Stop the music";
    }
    this.button.setAttribute("aria-pressed", String(isOn));
  }
}
