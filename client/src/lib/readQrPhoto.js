// A code photographed from the back of the room is small, one from the front is not: try both.
const LONGEST_SIDES = [900, 1800];

// Returns the text of the QR code in a photo, or null when there is none to be read.
export async function readQrPhoto(file) {
  const { default: Scanner } = await import('qr-scanner');
  // Drawn by hand because the library loads files from blob: addresses, which our CSP refuses.
  const photo = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    for (const side of LONGEST_SIDES) {
      const scale = Math.min(1, side / Math.max(photo.width, photo.height));
      canvas.width = Math.round(photo.width * scale);
      canvas.height = Math.round(photo.height * scale);
      canvas.getContext('2d').drawImage(photo, 0, 0, canvas.width, canvas.height);
      const found = await Scanner.scanImage(canvas, { returnDetailedScanResult: true }).catch(
        () => null,
      );
      if (found) return found.data;
    }
    return null;
  } finally {
    photo.close();
  }
}
