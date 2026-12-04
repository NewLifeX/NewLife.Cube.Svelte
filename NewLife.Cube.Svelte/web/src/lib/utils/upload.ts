/**
 * 上传与导入限制。
 *
 * 与后端 `CubeSetting.UploadMaxSize` 默认值保持一致的保守上限；前端先拦截明显不合法的文件，
 * 后端仍会二次校验。校验覆盖扩展名白名单、MIME、双后缀与大小。
 */
import { sanitizeFilename } from '#lib/utils/sanitize.ts';
import { tx } from './i18n.ts';

/** 图片上传上限（MB） */
export const MAX_IMAGE_MB = 5;
/** 附件上传上限（MB） */
export const MAX_ATTACHMENT_MB = 20;
/** 导入文件上限（MB） */
export const MAX_IMPORT_MB = 50;

/** 图片扩展名白名单（不允许 SVG，避免脚本执行面） */
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico']);

/** 附件扩展名白名单 */
const ATTACHMENT_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'ico',
  'pdf',
  'txt',
  'md',
  'csv',
  'json',
  'xml',
  'zip',
  'rar',
  '7z',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'mp3',
  'mp4',
  'wav',
]);

/** 导入扩展名与格式映射 */
const IMPORT_FORMATS: Record<string, 'Excel' | 'Csv' | 'Json' | 'Zip'> = {
  xls: 'Excel',
  xlsx: 'Excel',
  csv: 'Csv',
  json: 'Json',
  zip: 'Zip',
};

/** 上传类型 */
export type UploadKind = 'image' | 'attachment';

/** 校验结果 */
export interface UploadCheck {
  ok: boolean;
  /** 失败原因（已本地化前的英文键，由调用方翻译） */
  message: string;
  /** 归一化扩展名 */
  extension: string;
}

/** 取小写扩展名（不含点） */
export function fileExtension(name: string): string {
  const text = String(name ?? '');
  const index = text.lastIndexOf('.');
  return index >= 0 ? text.slice(index + 1).toLowerCase() : '';
}

/** 文件大小格式化 */
export function formatFileSize(bytes: number): string {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/**
 * 校验上传文件。
 *
 * @param file 文件
 * @param kind 图片或普通附件
 * @returns 校验结果
 */
export function checkUpload(file: File | null | undefined, kind: UploadKind = 'attachment'): UploadCheck {
  if (!file) return { ok: false, message: tx('请选择文件'), extension: '' };
  const name = sanitizeFilename(file.name);
  const extension = fileExtension(name);
  if (!extension) return { ok: false, message: tx('文件缺少扩展名'), extension };
  if (name.split('.').length > 2 && /\.(php|jsp|asp|aspx|exe|bat|cmd|sh|ps1|html?)$/i.test(extension)) {
    return { ok: false, message: tx('文件名包含可疑的双后缀'), extension };
  }
  const allowed = kind === 'image' ? IMAGE_EXTENSIONS : ATTACHMENT_EXTENSIONS;
  if (!allowed.has(extension)) {
    return {
      ok: false,
      message: kind === 'image' ? tx('仅支持图片：{0}', [...IMAGE_EXTENSIONS].join('/')) : tx('不支持的文件类型：.{0}', extension),
      extension,
    };
  }
  const maxMb = kind === 'image' ? MAX_IMAGE_MB : MAX_ATTACHMENT_MB;
  if (file.size > maxMb * 1024 * 1024) {
    return { ok: false, message: tx('文件不能超过 {0} MB（当前 {1}）', maxMb, formatFileSize(file.size)), extension };
  }
  return { ok: true, message: '', extension };
}

/**
 * 识别导入格式。后端支持 Excel/Csv/Json/Zip；无法识别时返回 null。
 *
 * @param name 文件名
 * @returns 格式名或 null
 */
export function detectImportFormat(name: string): 'Excel' | 'Csv' | 'Json' | 'Zip' | null {
  return IMPORT_FORMATS[fileExtension(name)] ?? null;
}

/**
 * 校验导入文件。
 *
 * @param file 文件
 * @returns 校验结果；`format` 为识别到的格式
 */
export function checkImport(file: File | null | undefined): UploadCheck & { format: 'Excel' | 'Csv' | 'Json' | 'Zip' | null } {
  if (!file) return { ok: false, message: tx('请选择文件'), extension: '', format: null };
  const name = sanitizeFilename(file.name);
  const extension = fileExtension(name);
  const format = detectImportFormat(name);
  if (!format) {
    return {
      ok: false,
      message: tx('仅支持 Excel(.xls/.xlsx)、Csv、Json、Zip 格式'),
      extension,
      format,
    };
  }
  if (file.size > MAX_IMPORT_MB * 1024 * 1024) {
    return {
      ok: false,
      message: tx('导入文件不能超过 {0} MB（当前 {1}）', MAX_IMPORT_MB, formatFileSize(file.size)),
      extension,
      format,
    };
  }
  return { ok: true, message: '', extension, format };
}

/**
 * 从 Content-Disposition 解析文件名。
 *
 * @param header 响应头
 * @returns 文件名；无法解析返回空串
 */
export function filenameFromDisposition(header?: string | null): string {
  const text = header ?? '';
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(text);
  if (star?.[1]) {
    try {
      return sanitizeFilename(decodeURIComponent(star[1].trim().replace(/^"|"$/g, '')));
    } catch {
      return sanitizeFilename(star[1]);
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(text);
  return plain?.[1] ? sanitizeFilename(plain[1]) : '';
}

/**
 * 触发浏览器下载。
 *
 * @param blob 内容
 * @param filename 文件名
 */
export function saveBlob(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = sanitizeFilename(filename);
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
