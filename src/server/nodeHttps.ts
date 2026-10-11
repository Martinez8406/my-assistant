export async function nodeHttpsRequest(options: {
  hostname: string;
  path: string;
  method?: string;
  headers?: Record<string, string>;
  body?: Buffer;
}): Promise<{ status: number; buffer: Buffer }> {
  const https = await import('node:https');
  const body = options.body;

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: options.hostname,
        path: options.path,
        method: options.method || 'POST',
        headers: options.headers,
        rejectUnauthorized: false,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 500,
            buffer: Buffer.concat(chunks),
          });
        });
      }
    );
    req.on('error', reject);
    if (body && body.length) req.write(body);
    req.end();
  });
}
