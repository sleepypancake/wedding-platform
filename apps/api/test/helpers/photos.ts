import sharp from 'sharp';

// Снимки для тестов создаются на месте: в репозитории нет настоящих фотографий
export const jpegBytes = (width = 600, height = 400, color = { r: 200, g: 30, b: 30 }) =>
  sharp({ create: { width, height, channels: 3, background: color } })
    .jpeg()
    .toBuffer();

export const pngBytes = (width = 300, height = 200) =>
  sharp({ create: { width, height, channels: 3, background: { r: 10, g: 120, b: 200 } } })
    .png()
    .toBuffer();

// Загрузка фото: тело запроса — сам файл
export async function uploadFile<T = Record<string, unknown>>(
  url: string,
  path: string,
  bytes: Buffer | Uint8Array,
  {
    cookie,
    token,
    contentType = 'image/jpeg',
  }: { cookie?: string; token?: string; contentType?: string } = {},
): Promise<{ status: number; body: T }> {
  const response = await fetch(`${url}${path}`, {
    method: 'POST',
    headers: {
      'content-type': contentType,
      ...(cookie ? { cookie } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: bytes,
  });
  const text = await response.text();

  return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T };
}
