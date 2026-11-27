import React, { useState } from 'react';
import { AlertTriangle, ClipboardPaste, Eraser } from 'lucide-react';
import { ParsedBuyerChat, parseBuyerChatText } from '../utils/smartPasteBuyer';

interface SmartPasteBuyerBoxProps {
  onApplyParsed: (parsed: ParsedBuyerChat) => void;
  lockUsername?: boolean;
}

export const SmartPasteBuyerBox: React.FC<SmartPasteBuyerBoxProps> = ({
  onApplyParsed,
  lockUsername = false,
}) => {
  const [rawText, setRawText] = useState('');
  const [detectedFields, setDetectedFields] = useState<string[]>([]);

  const handleTextChange = (nextText: string) => {
    setRawText(nextText);
    if (!nextText.trim()) {
      setDetectedFields([]);
      return;
    }
    const parsed = parseBuyerChatText(nextText);
    const filteredFields = lockUsername
      ? parsed.detectedFields.filter((f) => f !== 'Username IG')
      : parsed.detectedFields;
    setDetectedFields(filteredFields);
    onApplyParsed(parsed);
  };

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="smart-paste-buyer"
          className="flex items-center gap-1.5 text-xs font-bold text-blue-900"
        >
          <ClipboardPaste className="h-3.5 w-3.5 text-blue-700" />
          Smart Paste dari Chat DM IG
        </label>
        {rawText && (
          <button
            type="button"
            onClick={() => handleTextChange('')}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-white hover:text-slate-900 transition-colors"
          >
            <Eraser className="h-3 w-3" />
            Bersihkan
          </button>
        )}
      </div>

      <textarea
        id="smart-paste-buyer"
        rows={4}
        value={rawText}
        onChange={(e) => handleTextChange(e.target.value)}
        placeholder={
          'Tempel (paste) chat registrasi buyer dari DM IG di sini untuk isi otomatis...\nContoh:\n@andi_cast\nAndi Pratama\n081234567890\nJl. Kemang Selatan VIII No. 14, Mampang Prapatan, Jakarta Selatan 12730'
        }
        className="w-full rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
      />

      {rawText.trim() ? (
        detectedFields.length > 0 ? (
          <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold">
                Auto-generate berhasil ({detectedFields.join(', ')})
              </p>
              <p className="text-amber-900">
                Peringatan: harap cek ulang isian Username IG, Nama Penerima, No. HP/WA, dan
                Alamat Lengkap di bawah (serta konfirmasikan ke buyer bila perlu) — semua kolom
                bisa langsung diedit sebelum disimpan.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <p>
              Format belum terdeteksi otomatis. Silakan lengkapi atau rapikan kolom di bawah secara
              manual, lalu periksa kembali sebelum disimpan.
            </p>
          </div>
        )
      ) : (
        <p className="text-[11px] text-slate-600">
          Otomatis mengisi Username IG, Nama Penerima, No. HP/WA, dan Alamat Lengkap. Seluruh
          kolom di bawah tetap dapat diedit sebelum disimpan.
        </p>
      )}
    </div>
  );
};
