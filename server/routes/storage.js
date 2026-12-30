import express from 'express';
import { optionalAuth } from '../middleware/auth.js';
import { createR2PresignedUpload, isR2Configured } from '../services/r2Service.js';

const router = express.Router();
router.use(optionalAuth);

router.get('/status', (_req, res) => {
  res.json({
    storage: isR2Configured() ? 'cloudflare-r2' : 'local',
    r2Configured: isR2Configured(),
  });
});

router.post('/presign', async (req, res) => {
  try {
    const { filename, contentType, fileSizeBytes, semesterId = 3, folder = 'community' } = req.body || {};
    if (!filename) {
      return res.status(400).json({ error: 'filename is required.' });
    }
    if (folder === 'ocr-scans' && req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Admin privileges required for OCR scan storage.' });
    }

    const result = await createR2PresignedUpload({
      originalFilename: filename,
      contentType,
      fileSizeBytes,
      semesterId,
      folder,
    });

    return res.json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not create presigned upload URL.' });
  }
});

export default router;
