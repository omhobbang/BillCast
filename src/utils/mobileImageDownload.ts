export interface ImageSaveResult {
  method: 'blob-download' | 'preview-fallback';
  objectUrl: string;
}

export function isRestrictedMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  const isOemOrInAppBrowser =
    /VivoBrowser|HeyTapBrowser|OppoBrowser|RealmeBrowser|MiuiBrowser|UCBrowser|MQQBrowser|FBAN|FBAV|Instagram|Line|MicroMessenger|;\s*wv\)/i.test(
      ua
    );
  return isIos || isOemOrInAppBrowser;
}

export function triggerObjectUrlDownload(objectUrl: string, fileName: string): void {
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function saveImageBlobWithFallback(blob: Blob, fileName: string): ImageSaveResult {
  const objectUrl = URL.createObjectURL(blob);

  if (isRestrictedMobileBrowser()) {
    return { method: 'preview-fallback', objectUrl };
  }

  try {
    triggerObjectUrlDownload(objectUrl, fileName);
    return { method: 'blob-download', objectUrl };
  } catch {
    return { method: 'preview-fallback', objectUrl };
  }
}
