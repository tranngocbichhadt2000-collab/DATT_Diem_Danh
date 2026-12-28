import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { parseCheckinLink } from '../lib/checkinUrl.js';
import { Button } from './Button.jsx';

// Browsers allow the camera only on https or localhost.
export const canScan = () => Boolean(navigator.mediaDevices?.getUserMedia);

export function QrScanner({ onScan, onClose }) {
  const video = useRef(null);
  const [message, setMessage] = useState('Đang mở camera…');
  const decoded = useEffectEvent((text) => {
    const link = parseCheckinLink(text);
    if (link) onScan(link);
    else setMessage('Đây không phải mã điểm danh. Hãy quét mã trên màn hình lớp học.');
  });

  useEffect(() => {
    let scanner;
    let stopped = false;
    (async () => {
      const { default: Scanner } = await import('qr-scanner');
      if (stopped) return;
      scanner = new Scanner(video.current, ({ data }) => decoded(data), {
        preferredCamera: 'environment',
        returnDetailedScanResult: true,
        onDecodeError: () => {},
      });
      await scanner.start();
      if (!stopped) setMessage('Đưa mã QR vào giữa khung hình.');
    })().catch(() => {
      if (!stopped) {
        setMessage('Không mở được camera. Hãy cho phép dùng camera, hoặc nhập mã 6 chữ số.');
      }
    });
    return () => {
      stopped = true;
      scanner?.destroy();
    };
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <video
        ref={video}
        muted
        playsInline
        className="aspect-square w-full rounded-xl bg-ink object-cover"
      />
      <p role="status" className="text-center text-muted">
        {message}
      </p>
      <Button variant="secondary" onClick={onClose}>
        Tắt camera
      </Button>
    </div>
  );
}
