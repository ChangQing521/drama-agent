import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuid } from 'uuid';
import { ok, fail } from '../utils/response';

const router = Router();

// Ensure upload directory exists
const UPLOAD_DIR = path.join(process.cwd(), 'data', 'projects', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Configure multer storage
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const name = `${uuid()}${ext}`;
    cb(null, name);
  },
});

function createUpload(extensions: string[], maxSizeMb: number) {
  return multer({
    storage,
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, extensions.includes(ext));
    },
    limits: { fileSize: maxSizeMb * 1024 * 1024 },
  });
}

const imageUpload = createUpload(
  ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.tiff', '.heic', '.heif'],
  30,
);
const audioUpload = createUpload(['.wav', '.mp3'], 15);
const videoUpload = createUpload(['.mp4', '.mov'], 200);

function respondWithFile(req: Request, res: Response) {
  if (!req.file) {
    fail(res, 'No supported file uploaded', 'UPLOAD_ERROR');
    return;
  }
  ok(res, {
    url: `/storage/uploads/${req.file.filename}`,
    filename: req.file.filename,
    mimeType: req.file.mimetype,
    size: req.file.size,
  });
}

/**
 * POST /api/upload/image
 * Upload a single image file.
 * Returns the file URL.
 */
router.post('/image', imageUpload.single('file'), respondWithFile);
router.post('/audio', audioUpload.single('file'), respondWithFile);
router.post('/video', videoUpload.single('file'), respondWithFile);

/**
 * DELETE /api/upload/:filename
 * Delete an uploaded file.
 */
router.delete('/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  if (filename !== req.params.filename) {
    fail(res, 'Invalid filename', 'VALIDATION_ERROR');
    return;
  }

  const filePath = path.join(UPLOAD_DIR, filename);
  if (!fs.existsSync(filePath)) {
    fail(res, 'File not found', 'NOT_FOUND', 404);
    return;
  }
  fs.unlinkSync(filePath);
  ok(res, { deleted: true });
});

export default router;
