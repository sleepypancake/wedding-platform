import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { CliError } from './cli-error.js';

type Input = NodeJS.ReadableStream & { isTTY?: boolean };

// С терминала — скрытый ввод с повтором, иначе первая строка stdin.
// Из аргументов пароль не берётся: они видны в истории и списке процессов.
export async function readPassword(input: Input, output: NodeJS.WritableStream): Promise<string> {
  const interactive = Boolean(input.isTTY);
  // эхо readline уходит в никуда, подсказки пишутся в output напрямую
  const muted = new Writable({ write: (_chunk, _encoding, done) => done() });
  const reader = createInterface({ input, output: muted, terminal: interactive });
  const lines = reader[Symbol.asyncIterator]();
  reader.on('SIGINT', () => reader.close());

  const ask = async (prompt: string): Promise<string> => {
    if (interactive) output.write(prompt);
    const { value, done } = await lines.next();
    if (interactive) output.write('\n');
    if (done) throw new CliError('Пароль не введён');
    return value;
  };

  try {
    const password = await ask('Пароль: ');
    if (interactive && (await ask('Повторите пароль: ')) !== password) {
      throw new CliError('Пароли не совпадают');
    }
    return password;
  } finally {
    reader.close();
  }
}
