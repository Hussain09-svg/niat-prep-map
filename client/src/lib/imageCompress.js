import { apiRequest } from './api.js';

export function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Compresses exam paper photos on the client using HTML5 Canvas before upload
 * (shrinking ~4 MB phone photos down to <= 400 KB WebP/JPEG for 10 GB R2 free tier).
 * Non-image files (PDF, DOCX, etc.) are returned untouched.
 */
export async function compressImageForUpload(
  file,
  { maxDimension = 1800, targetBytes = 400 * 1024 } = {}
) {
  if (!file || !file.type?.startsWith('image/') || file.type === 'image/svg+xml') {
    return {
      file,
      originalBytes: file?.size || 0,
      compressedBytes: file?.size || 0,
      savedPercent: 0,
      wasCompressed: false,
    };
  }

  const originalBytes = file.size;
  const img = await loadImageFromFile(file);

  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  let width = Math.max(1, Math.round(img.width * scale));
  let height = Math.max(1, Math.round(img.height * scale));

  // If already small and within dimensions, return as-is
  if (originalBytes <= targetBytes && scale === 1) {
    return {
      file,
      originalBytes,
      compressedBytes: originalBytes,
      savedPercent: 0,
      wasCompressed: false,
    };
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  let bestBlob = null;
  const qualities = [0.82, 0.72, 0.62, 0.52, 0.42];
  const mimesToTry = ['image/webp', 'image/jpeg'];

  for (let pass = 0; pass < 2; pass++) {
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const mime of mimesToTry) {
      for (const q of qualities) {
        const blob = await canvasToBlob(canvas, mime, q);
        if (!blob) continue;
        if (!bestBlob || blob.size < bestBlob.size) {
          bestBlob = blob;
        }
        if (blob.size <= targetBytes) {
          bestBlob = blob;
          break;
        }
      }
      if (bestBlob && bestBlob.size <= targetBytes) break;
    }

    if (bestBlob && bestBlob.size <= targetBytes) break;
    // Second pass scales dimensions down further if still > 400 KB
    width = Math.max(600, Math.round(width * 0.75));
    height = Math.max(600, Math.round(height * 0.75));
  }

  if (!bestBlob || bestBlob.size >= originalBytes) {
    return {
      file,
      originalBytes,
      compressedBytes: originalBytes,
      savedPercent: 0,
      wasCompressed: false,
    };
  }

  const ext = bestBlob.type === 'image/webp' ? '.webp' : '.jpg';
  const baseName = file.name.replace(/\.[^.]+$/, '');
  const compressedFile = new File([bestBlob], `${baseName}${ext}`, {
    type: bestBlob.type,
    lastModified: Date.now(),
  });

  const savedPercent = Math.max(0, Math.round(((originalBytes - compressedFile.size) / originalBytes) * 100));

  return {
    file: compressedFile,
    originalBytes,
    compressedBytes: compressedFile.size,
    savedPercent,
    wasCompressed: true,
  };
}

/**
 * Requests a Cloudflare R2 presigned PUT URL and uploads directly from browser if R2 is configured.
 * Returns { mode: 'r2', publicUrl } or { mode: 'local', publicUrl: null }.
 */
export async function uploadFileWithPresign(file, { semesterId = 3, folder = 'community' } = {}) {
  let presign;
  try {
    presign = await apiRequest('/api/storage/presign', {
      method: 'POST',
      body: {
        filename: file.name,
        contentType: file.type || 'application/octet-stream',
        fileSizeBytes: file.size,
        semesterId,
        folder,
      },
    });
  } catch (err) {
    if (err.status === 404) {
      return { mode: 'local', publicUrl: null };
    }
    throw err;
  }

  if (presign.mode !== 'r2' || !presign.uploadUrl) {
    return { mode: 'local', publicUrl: null };
  }

  const putRes = await fetch(presign.uploadUrl, {
    method: 'PUT',
    headers: presign.headers || { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });

  if (!putRes.ok) {
    throw new Error(`Cloudflare R2 upload failed (${putRes.status}).`);
  }

  return { mode: 'r2', publicUrl: presign.publicUrl, key: presign.key };
}
