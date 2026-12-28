import { ScanLine } from 'lucide-react';
import { useRef, useState } from 'react';
import { parseCheckinLink } from '../lib/checkinUrl.js';
import { readQrPhoto } from '../lib/readQrPhoto.js';
import { Button } from './Button.jsx';

// Over plain http a page may not show the camera itself, but it may ask the phone for a photo.
export const canTakePhoto = () => Boolean(window.matchMedia?.('(pointer: coarse)').matches);

export function QrPhotoButton({ onScan }) {
  const input = useRef(null);
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);

  const read = async (event) => {
    const [file] = event.target.files;
    // Lets the same photo be chosen again.
    event.target.value = '';
    if (!file) return;
    setFailed(false);
    setReading(true);
    const link = parseCheckinLink(await readQrPhoto(file).catch(() => null));
    if (link) {
      onScan(link);
      return;
    }
    setReading(false);
    setFailed(true);
  };

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-testid="qr-photo"
        onChange={read}
      />
      <Button size="lg" icon={ScanLine} busy={reading} onClick={() => input.current.click()}>
        {reading ? 'Đang đọc mã…' : 'Quét mã QR'}
      </Button>
      {failed && (
        <p role="alert" className="rounded-lg bg-absent-soft px-4 py-3 text-sm text-absent-ink">
          Chưa đọc được mã điểm danh trong ảnh. Hãy chụp lại gần hơn, để cả mã QR nằm rõ trong khung
          hình.
        </p>
      )}
    </div>
  );
}
