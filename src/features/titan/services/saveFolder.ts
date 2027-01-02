import { idbDelete, idbGet, idbSet, IDB_KEYS } from './titanIdb';

const EXPORT_ROOT_PATH_KEY = 'alu_export_root_path_v1';

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    mode?: 'read' | 'readwrite';
    startIn?: 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';
  }) => Promise<FileSystemDirectoryHandle>;
}

interface PermissionAwareDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

export function isRunningInCrossOriginIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.self === window.top) return false;
    // Accessing top.location.href throws SecurityError in cross-origin subframes.
    void window.top?.location.href;
    return false;
  } catch {
    return true;
  }
}

export function isDirectoryPickerSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function';
}

export const CROSS_ORIGIN_PICKER_MESSAGE =
  'Trang đang mở trong khung xem trước (iframe khác tên miền) nên trình duyệt chặn nút chọn thư mục. Hãy mở ứng dụng trực tiếp ở một tab Chrome/Edge riêng (không nằm trong khung xem trước) để chọn thư mục gốc — hiện tại khi xuất file hệ thống vẫn tải về bình thường.';

export function sanitizeFolderName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/g, '')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') return '';
  return cleaned;
}

export function loadExportRootPathLabel(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(EXPORT_ROOT_PATH_KEY) || '';
  } catch {
    return '';
  }
}

export function saveExportRootPathLabel(value: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (value.trim()) {
      window.localStorage.setItem(EXPORT_ROOT_PATH_KEY, value.trim());
    } else {
      window.localStorage.removeItem(EXPORT_ROOT_PATH_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function getStoredExportDirHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const handle = await idbGet<FileSystemDirectoryHandle>(IDB_KEYS.exportDirHandle);
    return handle ?? null;
  } catch {
    return null;
  }
}

export async function pickExportDirectory(): Promise<FileSystemDirectoryHandle | null> {
  if (!isDirectoryPickerSupported()) return null;
  if (isRunningInCrossOriginIframe()) {
    throw new Error(CROSS_ORIGIN_PICKER_MESSAGE);
  }
  const win = window as DirectoryPickerWindow;
  let handle: FileSystemDirectoryHandle;
  try {
    handle = await win.showDirectoryPicker!({ mode: 'readwrite' });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const message = err instanceof Error ? err.message : '';
    if (
      (err instanceof DOMException && err.name === 'SecurityError') ||
      /cross[\s-]?origin/i.test(message) ||
      /sub[\s-]?frame/i.test(message)
    ) {
      throw new Error(CROSS_ORIGIN_PICKER_MESSAGE);
    }
    throw err;
  }
  await idbSet(IDB_KEYS.exportDirHandle, handle);
  return handle;
}

export async function clearExportDirectory(): Promise<void> {
  await idbDelete(IDB_KEYS.exportDirHandle);
}

export async function ensureDirectoryWritePermission(
  handle: FileSystemDirectoryHandle,
  allowPrompt: boolean
): Promise<boolean> {
  const permHandle = handle as PermissionAwareDirectoryHandle;
  try {
    if (typeof permHandle.queryPermission === 'function') {
      const state = await permHandle.queryPermission({ mode: 'readwrite' });
      if (state === 'granted') return true;
      if (!allowPrompt) return false;
    }
    if (allowPrompt && typeof permHandle.requestPermission === 'function') {
      const requested = await permHandle.requestPermission({ mode: 'readwrite' });
      return requested === 'granted';
    }
    return typeof permHandle.queryPermission !== 'function';
  } catch {
    return false;
  }
}

export function isAbsoluteOsPath(raw: string): boolean {
  const s = raw.trim();
  return /^[A-Za-z]:[\\/]/.test(s) || /^\\\\/.test(s) || s.startsWith('/');
}

export function splitRelativeFolderSegments(rawFolderName: string): string[] {
  const trimmed = rawFolderName.trim();
  if (!trimmed || isAbsoluteOsPath(trimmed)) return [];
  return trimmed
    .split(/[\\/]+/)
    .map((part) => sanitizeFolderName(part))
    .filter(Boolean);
}

export async function getCustomerSubfolderIfExists(
  rootHandle: FileSystemDirectoryHandle,
  rawFolderName: string
): Promise<FileSystemDirectoryHandle | null> {
  const segments = splitRelativeFolderSegments(rawFolderName);
  if (segments.length === 0) return null;
  let current = rootHandle;
  for (const segment of segments) {
    try {
      current = await current.getDirectoryHandle(segment, { create: false });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotFoundError') {
        return null;
      }
      throw err;
    }
  }
  return current;
}

export async function createCustomerSubfolder(
  rootHandle: FileSystemDirectoryHandle,
  rawFolderName: string
): Promise<FileSystemDirectoryHandle> {
  const segments = splitRelativeFolderSegments(rawFolderName);
  if (segments.length === 0) {
    throw new Error(
      isAbsoluteOsPath(rawFolderName)
        ? 'Vui lòng nhập tên thư mục con nằm trong thư mục gốc (không dán đường dẫn đầy đủ như C:\\... hay D:\\...).'
        : 'Tên thư mục khách hàng không hợp lệ.'
    );
  }
  let current = rootHandle;
  for (const segment of segments) {
    current = await current.getDirectoryHandle(segment, { create: true });
  }
  return current;
}

function isStaleOrLockedFileError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = `${err.name} ${err.message}`;
  return (
    err.name === 'InvalidStateError' ||
    err.name === 'NoModificationAllowedError' ||
    /state cached in an interface object/i.test(msg) ||
    /state had changed since it was read from disk/i.test(msg) ||
    /no modification allowed/i.test(msg) ||
    /being used by another process/i.test(msg) ||
    /locked/i.test(msg)
  );
}

function appendFileSuffix(fileName: string, counter: number): string {
  const dotIdx = fileName.lastIndexOf('.');
  if (dotIdx <= 0) return `${fileName} (${counter})`;
  return `${fileName.slice(0, dotIdx)} (${counter})${fileName.slice(dotIdx)}`;
}

export async function writeBlobToDirectory(
  dirHandle: FileSystemDirectoryHandle,
  fileName: string,
  blob: Blob
): Promise<string> {
  const tryWrite = async (targetName: string): Promise<void> => {
    const fileHandle = await dirHandle.getFileHandle(targetName, { create: true });
    const writable = await fileHandle.createWritable();
    try {
      await writable.write(blob);
    } finally {
      await writable.close();
    }
  };

  try {
    await tryWrite(fileName);
    return fileName;
  } catch (firstErr) {
    if (!isStaleOrLockedFileError(firstErr)) {
      throw firstErr;
    }
    let lastErr: unknown = firstErr;
    for (let i = 1; i <= 20; i++) {
      const candidate = appendFileSuffix(fileName, i);
      try {
        await tryWrite(candidate);
        return candidate;
      } catch (retryErr) {
        if (!isStaleOrLockedFileError(retryErr)) {
          throw retryErr;
        }
        lastErr = retryErr;
      }
    }
    throw lastErr;
  }
}

export function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
