// Не больше `limit` задач одновременно, остальные ждут своей очереди (ADR-02)
export class Semaphore {
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly limit: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.active += 1;
    }
    try {
      return await task();
    } finally {
      // место сразу передаётся следующему в очереди
      const next = this.waiting.shift();
      if (next) next();
      else this.active -= 1;
    }
  }
}
