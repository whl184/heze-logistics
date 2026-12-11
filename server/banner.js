import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppError } from './domain.js';

export const MAX_BANNER_IMAGE_BYTES = 2 * 1024 * 1024;
export const LOCAL_BANNER_IMAGE = /^\/uploads\/ads\/[a-f0-9-]+\.(png|jpg|webp)$/;
const UPLOADED_BANNER_FILENAME = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(png|jpg|webp)$/;
const UPLOAD_DRAFT_LIFETIME = 24 * 60 * 60 * 1000;

export function pruneBannerImages(directory, banners, instant = Date.now()) {
  const retained = new Set(banners.map((banner) => banner.imageUrl));
  let files;
  try {
    files = readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  for (const file of files) {
    if (!file.isFile() || !UPLOADED_BANNER_FILENAME.test(file.name)) continue;
    if (retained.has(`/uploads/ads/${file.name}`)) continue;
    const path = join(directory, file.name);
    try {
      if (instant - statSync(path).mtimeMs >= UPLOAD_DRAFT_LIFETIME) unlinkSync(path);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}
const safeImageUrl = (value) => {
  if (LOCAL_BANNER_IMAGE.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
};
export const bannerListSchema = z
  .array(
    z.object({
      id: z.string().trim().min(1).max(80),
      title: z.string().trim().max(80).default(''),
      imageUrl: z
        .string()
        .trim()
        .max(2048)
        .refine(safeImageUrl, '请先上传图片，或使用有效的 HTTPS 图片地址'),
      sortOrder: z.number().int().min(0).max(9999).default(0),
      active: z.boolean().default(true),
    }),
  )
  .max(10, '首页广告最多保存10张')
  .refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length, '广告编号不能重复');

export function saveBannerImage(base64, directory) {
  if (typeof base64 !== 'string') throw new AppError(400, '请选择要上传的图片', 'INVALID_IMAGE');
  const encoded = base64.replace(/^data:image\/(?:png|jpeg|webp);base64,/, '');
  if (encoded.length > Math.ceil(MAX_BANNER_IMAGE_BYTES / 3) * 4)
    throw new AppError(413, '图片不能超过2MB，请压缩后重试', 'IMAGE_TOO_LARGE');
  if (!encoded || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))
    throw new AppError(400, '图片数据无效，请重新选择图片', 'INVALID_IMAGE');
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.toString('base64') !== encoded)
    throw new AppError(400, '图片数据无效，请重新选择图片', 'INVALID_IMAGE');
  if (bytes.length > MAX_BANNER_IMAGE_BYTES)
    throw new AppError(413, '图片不能超过2MB，请压缩后重试', 'IMAGE_TOO_LARGE');
  let extension = '';
  if (
    bytes.length >= 33 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    bytes.toString('ascii', 12, 16) === 'IHDR'
  ) {
    extension = 'png';
  } else if (
    bytes.length >= 12 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff &&
    bytes[bytes.length - 2] === 0xff &&
    bytes[bytes.length - 1] === 0xd9
  ) {
    extension = 'jpg';
  } else if (
    bytes.length >= 20 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP' &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(bytes.toString('ascii', 12, 16)) &&
    bytes.readUInt32LE(4) + 8 === bytes.length
  ) {
    extension = 'webp';
  }
  if (!extension)
    throw new AppError(
      400,
      '只支持 PNG、JPG、WebP 图片，不支持 SVG 或网页文件',
      'UNSUPPORTED_IMAGE',
    );
  const filename = `${randomUUID()}.${extension}`;
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, filename), bytes, { flag: 'wx' });
  return { imageUrl: `/uploads/ads/${filename}`, size: bytes.length };
}
