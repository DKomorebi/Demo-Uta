import type { SongMeta } from "@/types/music";

// 只记录原队列中的下标。每次从未播放的下标中抽取一项，相当于逐步洗牌。
export class ShuffleOrder {
  private remaining: number[] = [];
  private length = 0;
  private history: number[] = [];
  private cursor = -1;

  constructor(queue: SongMeta[], current?: number) {
    this.extend(queue.length);
    if (current !== undefined) this.select(queue, current);
  }

  private extend(length: number) {
    for (let i = this.length; i < length; i++) this.remaining.push(i);
    this.length = length;
  }

  private remember(index: number) {
    this.history.length = this.cursor + 1;
    this.history.push(index);
    // 保留最近两轮，支持跨轮回退。
    if (this.history.length > this.length * 2) this.history.shift();
    this.cursor = this.history.length - 1;
  }

  select(queue: SongMeta[], index: number) {
    this.extend(queue.length);
    if (this.history[this.cursor] === index) return;
    const slot = this.remaining.indexOf(index);
    if (slot !== -1) this.remaining.splice(slot, 1);
    this.remember(index);
  }

  previous() {
    if (this.cursor <= 0) return undefined;
    return this.history[--this.cursor];
  }

  next(queue: SongMeta[], avoidId?: string) {
    if (this.cursor + 1 < this.history.length) return this.history[++this.cursor];
    this.extend(queue.length);
    if (!this.remaining.length) {
      this.length = 0;
      this.extend(queue.length);
    }
    const lastId = queue[this.history[this.cursor]]?.id ?? avoidId;
    let slot = Math.floor(Math.random() * this.remaining.length);
    if (lastId && queue[this.remaining[slot]].id === lastId) {
      const alternatives = this.remaining.filter(index => queue[index].id !== lastId);
      if (alternatives.length) {
        const index = alternatives[Math.floor(Math.random() * alternatives.length)];
        slot = this.remaining.indexOf(index);
      }
    }
    const index = this.remaining[slot];
    this.remaining[slot] = this.remaining[this.remaining.length - 1];
    this.remaining.pop();
    this.remember(index);
    return index;
  }
}
