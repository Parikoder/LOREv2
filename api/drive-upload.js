const MAX_CHUNK_BASE64_LENGTH = Math.ceil((2 * 1024 * 1024 * 4) / 3) + 8;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  const endpoint = process.env.DRIVE_UPLOAD_URL;
  if (!endpoint) return res.status(503).json({ ok: false, code: 'drive_not_configured', error: 'Google Drive upload is not configured yet.' });

  const body = req.body || {};
  const { action, name, mimeType, data, loreId, uploadId, index, total, size } = body;
  const isImage = /^image\//.test(mimeType || '');
  const isAudio = /^audio\//.test(mimeType || '');
  const isVideo = /^video\//.test(mimeType || '');
  if (!name || (!isImage && !isAudio && !isVideo)) {
    return res.status(400).json({ ok: false, error: 'Only image, audio and video files are allowed.' });
  }
  if (action === 'finalize') {
    if ((!isImage && !isAudio && !isVideo) || !uploadId || !total || Number(size) > 50 * 1024 * 1024) {
      return res.status(400).json({ ok: false, error: 'Images, audio and videos can be up to 50 MB.' });
    }
  } else if (!data || data.length > MAX_CHUNK_BASE64_LENGTH) {
    return res.status(400).json({ ok: false, error: 'Upload chunk is too large.' });
  }

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, name, mimeType, data, loreId, uploadId, index, total, size }),
      redirect: 'follow'
    });
    const result = await upstream.json().catch(() => null);
    if (!result || !result.ok || (action !== 'chunk' && !result.url)) {
      return res.status(502).json({ ok: false, error: (result && result.error) || 'Google Drive upload failed.' });
    }
    return res.status(200).json(result);
  } catch (err) {
    return res.status(502).json({ ok: false, error: 'Could not reach Google Drive upload.' });
  }
}
