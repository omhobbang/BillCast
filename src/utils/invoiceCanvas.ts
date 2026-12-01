import { AgendaSale, DatabaseBuyer, PengaturanToko, Transaksi } from '../types';
import { formatRupiah, formatTanggal } from './format';

export interface InvoiceRenderParams {
  toko: PengaturanToko;
  sale: AgendaSale;
  usernameIg: string;
  buyer?: DatabaseBuyer;
  sessionItems: Transaksi[];
  parkedItems: Array<Transaksi & { sale_name?: string }>;
  ongkirSesiIni: number;
  isCod?: boolean;
}

export function generateInvoiceText(params: InvoiceRenderParams): string {
  const { toko, sale, usernameIg, buyer, sessionItems, parkedItems } = params;
  const isCod = Boolean(params.isCod || sessionItems.some((item) => Boolean(item.is_cod)));
  const ongkirSesiIni = isCod ? 0 : params.ongkirSesiIni;
  const subtotalSesi = sessionItems.reduce((sum, item) => sum + item.subtotal, 0);
  const saldoOngkir = buyer?.saldo_ongkir_parkir ?? 0;
  const totalTagihan = subtotalSesi + ongkirSesiIni;

  const lines: string[] = [];
  lines.push(`*INVOICE ${toko.nama_toko.toUpperCase()}*`);
  if (toko.tagline_header.trim()) {
    lines.push(toko.tagline_header.trim());
  }
  if (toko.no_hp_toko?.trim()) {
    lines.push(`WA/HP Toko: ${toko.no_hp_toko.trim()}`);
  }
  lines.push('--------------------------------');
  lines.push(`Agenda : ${sale.nama_sale}`);
  lines.push(`Tanggal: ${formatTanggal(sale.tanggal)}`);
  lines.push(`Buyer  : @${usernameIg}`);
  if (isCod) {
    lines.push(`Metode : COD (Ketemuan / Ambil Langsung)`);
  }
  if (buyer?.nama_penerima) {
    lines.push(`Penerima: ${buyer.nama_penerima}${buyer.no_wa ? ` (${buyer.no_wa})` : ''}`);
  }
  if (buyer?.alamat_lengkap || buyer?.kecamatan_kota) {
    lines.push(
      `Alamat : ${[buyer.alamat_lengkap, buyer.kecamatan_kota, buyer.kode_pos]
        .filter(Boolean)
        .join(', ')}`
    );
  }
  lines.push('--------------------------------');
  lines.push('*RINCIAN ITEM SESI INI:*');
  sessionItems.forEach((item, idx) => {
    lines.push(
      `${idx + 1}. ${item.nama_item} (${item.qty}x @ ${formatRupiah(item.harga_satuan)}) = ${formatRupiah(item.subtotal)}`
    );
  });

  if (parkedItems.length > 0) {
    lines.push('');
    lines.push(`*BARANG TITIPAN / PARKIR SEBELUMNYA (${parkedItems.length} item — SUDAH LUNAS):*`);
    parkedItems.forEach((p, idx) => {
      lines.push(
        `• ${idx + 1}. ${p.nama_item} (${p.qty}x)${p.sale_name ? ` [${p.sale_name}]` : ''}`
      );
    });
  }

  lines.push('--------------------------------');
  lines.push(`Subtotal Item Sesi Ini : ${formatRupiah(subtotalSesi)}`);
  if (saldoOngkir > 0) {
    lines.push(`Saldo Ongkir Parkir    : Sudah Dibayar (${formatRupiah(saldoOngkir)})`);
    lines.push(
      isCod
        ? `Tambahan Ongkir (COD)  : ${formatRupiah(0)}`
        : `Tambahan Ongkir Sesi   : ${formatRupiah(ongkirSesiIni)}`
    );
  } else {
    lines.push(
      isCod
        ? `Ongkir (COD)           : ${formatRupiah(0)} (Ketemuan / Ambil Langsung)`
        : `Ongkir                 : ${formatRupiah(ongkirSesiIni)}`
    );
  }
  lines.push(`*TOTAL TAGIHAN         : ${formatRupiah(totalTagihan)}*`);
  lines.push('--------------------------------');
  if (toko.info_rekening.trim()) {
    lines.push('*TRANSFER PEMBAYARAN:*');
    lines.push(toko.info_rekening.trim());
    lines.push('');
  }
  if (toko.catatan_kaki.trim()) {
    lines.push(toko.catatan_kaki.trim());
  }

  return lines.join('\n');
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const result: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      result.push('');
      continue;
    }
    let currentLine = words[0];
    for (let i = 1; i < words.length; i++) {
      const testLine = `${currentLine} ${words[i]}`;
      if (ctx.measureText(testLine).width <= maxWidth) {
        currentLine = testLine;
      } else {
        result.push(currentLine);
        currentLine = words[i];
      }
    }
    result.push(currentLine);
  }
  return result;
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function renderInvoiceCanvas(
  params: InvoiceRenderParams
): Promise<HTMLCanvasElement> {
  const { toko, sale, usernameIg, buyer, sessionItems, parkedItems } = params;
  const isCod = Boolean(params.isCod || sessionItems.some((item) => Boolean(item.is_cod)));
  const ongkirSesiIni = isCod ? 0 : params.ongkirSesiIni;
  const subtotalSesi = sessionItems.reduce((sum, item) => sum + item.subtotal, 0);
  const saldoOngkir = buyer?.saldo_ongkir_parkir ?? 0;
  const totalTagihan = subtotalSesi + ongkirSesiIni;

  const width = 760;
  const padX = 44;
  const contentWidth = width - padX * 2;
  const scale = 2;

  // Measure pass using temporary canvas
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;

  const logoImg = await loadImageElement(toko.logo_data_url);

  // Compute dynamic height
  let y = 44;

  // Header height
  const headerTopHeight = logoImg ? 78 : 66;
  y += headerTopHeight + 22;

  // Divider + Buyer box
  mCtx.font = '400 13px "Plus Jakarta Sans", sans-serif';
  const addressText = buyer
    ? [buyer.alamat_lengkap, buyer.kecamatan_kota, buyer.kode_pos].filter(Boolean).join(', ')
    : '';
  const addressLines = addressText ? wrapTextLines(mCtx, addressText, contentWidth - 28) : [];
  const buyerBoxHeight =
    82 + (buyer?.nama_penerima ? 22 : 0) + (addressLines.length > 0 ? addressLines.length * 18 + 8 : 22);
  y += buyerBoxHeight + 24;

  // Session items table column geometry (measured so QTY, HARGA, SUBTOTAL never collide)
  const tableLeftX = padX + 12;
  const tableRightX = padX + contentWidth - 12;
  const colGap = 20;
  const itemToQtyGap = 18;

  mCtx.font = '600 12px "Plus Jakarta Sans", sans-serif';
  const qtyHeaderW = mCtx.measureText('QTY').width;
  const hargaHeaderW = mCtx.measureText('HARGA').width;
  const subtotalHeaderW = mCtx.measureText('SUBTOTAL').width;

  mCtx.font = '500 13px "JetBrains Mono", monospace';
  const maxQtyValueW = sessionItems.reduce(
    (max, item) => Math.max(max, mCtx.measureText(`${item.qty}x`).width),
    0
  );
  const maxHargaValueW = sessionItems.reduce(
    (max, item) => Math.max(max, mCtx.measureText(formatRupiah(item.harga_satuan)).width),
    0
  );

  mCtx.font = '600 13px "JetBrains Mono", monospace';
  const maxSubtotalValueW = sessionItems.reduce(
    (max, item) => Math.max(max, mCtx.measureText(formatRupiah(item.subtotal)).width),
    0
  );

  const subtotalColW = Math.max(92, subtotalHeaderW, maxSubtotalValueW);
  const hargaColW = Math.max(88, hargaHeaderW, maxHargaValueW);
  const qtyColW = Math.max(36, qtyHeaderW, maxQtyValueW);

  const subtotalRightX = tableRightX;
  const hargaRightX = subtotalRightX - subtotalColW - colGap;
  const qtyRightX = hargaRightX - hargaColW - colGap;
  const itemMaxWidth = Math.max(220, qtyRightX - qtyColW - itemToQtyGap - tableLeftX);

  // Session items table header + rows
  y += 32; // Section title
  y += 34; // Table header
  mCtx.font = '500 14px "Plus Jakarta Sans", sans-serif';
  const sessionRowHeights = sessionItems.map((item) => {
    const lines = wrapTextLines(mCtx, item.nama_item, itemMaxWidth);
    return Math.max(40, lines.length * 18 + 20);
  });
  y += sessionRowHeights.reduce((a, b) => a + b, 0) + 18;

  // Parked items section (optional)
  let parkedLinesList: string[][] = [];
  if (parkedItems.length > 0) {
    y += 36;
    mCtx.font = '400 13px "Plus Jakarta Sans", sans-serif';
    parkedLinesList = parkedItems.map((p) =>
      wrapTextLines(
        mCtx,
        `${p.nama_item} (${p.qty}x)${p.sale_name ? ` — ${p.sale_name}` : ''}`,
        contentWidth - 110
      )
    );
    const parkedBoxHeight =
      28 + parkedLinesList.reduce((sum, lines) => sum + lines.length * 18 + 8, 0);
    y += parkedBoxHeight + 22;
  }

  // Totals box
  y += saldoOngkir > 0 ? 132 : 104;
  y += 22;

  // Payment info box
  mCtx.font = '600 14px "JetBrains Mono", monospace';
  const bankLines = toko.info_rekening.trim()
    ? wrapTextLines(mCtx, toko.info_rekening.trim(), contentWidth - 32)
    : ['Hubungi admin untuk info rekening'];
  const bankBoxHeight = 46 + bankLines.length * 21;
  y += bankBoxHeight + 20;

  // Footer note
  mCtx.font = '400 12px "Plus Jakarta Sans", sans-serif';
  const footerLines = toko.catatan_kaki.trim()
    ? wrapTextLines(mCtx, toko.catatan_kaki.trim(), contentWidth)
    : [];
  y += footerLines.length * 18 + 38;

  const totalHeight = Math.max(620, y);

  // Actual render canvas
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, totalHeight);

  // Top dark slate accent bar
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, width, 10);

  let curY = 42;

  // Logo + Store Name
  let textStartX = padX;
  if (logoImg) {
    const logoSize = 56;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(padX, curY, logoSize, logoSize, 10);
    ctx.clip();
    ctx.drawImage(logoImg, padX, curY, logoSize, logoSize);
    ctx.restore();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.strokeRect(padX, curY, logoSize, logoSize);
    textStartX = padX + logoSize + 16;
  }

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(toko.nama_toko, textStartX, curY + 24);

  if (toko.tagline_header.trim()) {
    ctx.fillStyle = '#475569';
    ctx.font = '400 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(toko.tagline_header.slice(0, 68), textStartX, curY + 46);
  }

  if (toko.no_hp_toko?.trim()) {
    ctx.fillStyle = '#64748B';
    ctx.font = '500 12px "JetBrains Mono", monospace';
    ctx.fillText(`WA/HP: ${toko.no_hp_toko.trim()}`, textStartX, curY + 64);
  }

  // Right side INVOICE tag
  ctx.fillStyle = '#1D4ED8';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  const invLabel = 'INVOICE TAGIHAN';
  const invW = ctx.measureText(invLabel).width;
  ctx.fillText(invLabel, width - padX - invW, curY + 20);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 12px "JetBrains Mono", monospace';
  const dateLabel = formatTanggal(sale.tanggal);
  const dateW = ctx.measureText(dateLabel).width;
  ctx.fillText(dateLabel, width - padX - dateW, curY + 40);

  curY += headerTopHeight + 16;

  // Hairline divider
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, curY);
  ctx.lineTo(width - padX, curY);
  ctx.stroke();

  curY += 18;

  // Buyer Info Box
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.roundRect(padX, curY, contentWidth, buyerBoxHeight, 10);
  ctx.fill();
  ctx.stroke();

  let bY = curY + 24;
  ctx.fillStyle = '#64748B';
  ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('KEPADA PEMBELI', padX + 16, bY);

  ctx.fillStyle = '#64748B';
  const saleRight = sale.nama_sale;
  const saleW = ctx.measureText(saleRight).width;
  ctx.fillText(saleRight, width - padX - 16 - saleW, bY);

  bY += 24;
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`@${usernameIg}`, padX + 16, bY);

  if (isCod) {
    const codTag = 'COD · AMBIL LANGSUNG';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    const tagW = ctx.measureText(codTag).width + 16;
    const tagX = width - padX - 16 - tagW;
    ctx.fillStyle = '#ECFDF5';
    ctx.strokeStyle = '#6EE7B7';
    ctx.beginPath();
    ctx.roundRect(tagX, bY - 16, tagW, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#065F46';
    ctx.fillText(codTag, tagX + 8, bY - 1);
  }

  if (buyer?.nama_penerima) {
    bY += 22;
    ctx.fillStyle = '#334155';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `${buyer.nama_penerima}${buyer.no_wa ? ` · ${buyer.no_wa}` : ''}`,
      padX + 16,
      bY
    );
  }

  bY += 20;
  ctx.fillStyle = '#475569';
  ctx.font = '400 13px "Plus Jakarta Sans", sans-serif';
  if (addressLines.length > 0) {
    addressLines.forEach((line) => {
      ctx.fillText(line, padX + 16, bY);
      bY += 18;
    });
  } else {
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('Alamat tujuan belum dilengkapi', padX + 16, bY);
  }

  curY += buyerBoxHeight + 26;

  // Session Items Section
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Rincian Item Sesi Ini (${sessionItems.length} item)`, padX, curY);
  curY += 12;

  // Table header
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(padX, curY, contentWidth, 32);
  ctx.fillStyle = '#475569';
  ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ITEM DIECAST', tableLeftX, curY + 21);

  const qtyLabel = 'QTY';
  ctx.fillText(qtyLabel, qtyRightX - ctx.measureText(qtyLabel).width, curY + 21);

  const hargaLabel = 'HARGA';
  ctx.fillText(hargaLabel, hargaRightX - ctx.measureText(hargaLabel).width, curY + 21);

  const subLabel = 'SUBTOTAL';
  ctx.fillText(subLabel, subtotalRightX - ctx.measureText(subLabel).width, curY + 21);
  curY += 32;

  // Table rows
  sessionItems.forEach((item, idx) => {
    const rHeight = sessionRowHeights[idx];
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(padX, curY + rHeight);
    ctx.lineTo(width - padX, curY + rHeight);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
    const itemLines = wrapTextLines(ctx, item.nama_item, itemMaxWidth);
    itemLines.forEach((line, lIdx) => {
      ctx.fillText(line, tableLeftX, curY + 24 + lIdx * 18);
    });

    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.fillStyle = '#334155';
    const qtyStr = `${item.qty}x`;
    ctx.fillText(qtyStr, qtyRightX - ctx.measureText(qtyStr).width, curY + 24);

    const hargaStr = formatRupiah(item.harga_satuan);
    ctx.fillText(hargaStr, hargaRightX - ctx.measureText(hargaStr).width, curY + 24);

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    const subStr = formatRupiah(item.subtotal);
    ctx.fillText(subStr, subtotalRightX - ctx.measureText(subStr).width, curY + 24);

    curY += rHeight;
  });

  curY += 20;

  // Parked items block
  if (parkedItems.length > 0) {
    ctx.fillStyle = '#92400E';
    ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `Barang Titipan / Parkir Sebelumnya (${parkedItems.length} item · Sudah Lunas)`,
      padX,
      curY
    );
    curY += 10;

    const parkedBoxHeight =
      24 + parkedLinesList.reduce((sum, lines) => sum + lines.length * 18 + 8, 0);

    ctx.fillStyle = '#FFFBEB';
    ctx.strokeStyle = '#FDE68A';
    ctx.beginPath();
    ctx.roundRect(padX, curY, contentWidth, parkedBoxHeight, 8);
    ctx.fill();
    ctx.stroke();

    let pY = curY + 22;
    parkedItems.forEach((_p, idx) => {
      const lines = parkedLinesList[idx];
      ctx.fillStyle = '#78350F';
      ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
      lines.forEach((line, lIdx) => {
        ctx.fillText(lIdx === 0 ? `• ${line}` : `  ${line}`, padX + 14, pY);
        pY += 18;
      });
      ctx.fillStyle = '#B45309';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      const lunasTag = 'LUNAS';
      ctx.fillText(lunasTag, width - padX - 14 - ctx.measureText(lunasTag).width, pY - 18);
      pY += 6;
    });

    curY += parkedBoxHeight + 22;
  }

  // Summary Totals Box
  const totalsHeight = saldoOngkir > 0 ? 124 : 96;
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.roundRect(padX, curY, contentWidth, totalsHeight, 10);
  ctx.fill();
  ctx.stroke();

  let tY = curY + 26;
  ctx.fillStyle = '#475569';
  ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Subtotal Item Sesi Ini', padX + 16, tY);
  ctx.fillStyle = '#0F172A';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  const subTotalStr = formatRupiah(subtotalSesi);
  ctx.fillText(subTotalStr, width - padX - 16 - ctx.measureText(subTotalStr).width, tY);

  tY += 26;
  if (saldoOngkir > 0) {
    ctx.fillStyle = '#15803D';
    ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Saldo Ongkir Parkir Terbayar', padX + 16, tY);
    ctx.font = '600 13px "JetBrains Mono", monospace';
    const saldoStr = `Sudah Dibayar (${formatRupiah(saldoOngkir)})`;
    ctx.fillText(saldoStr, width - padX - 16 - ctx.measureText(saldoStr).width, tY);
    tY += 26;
    ctx.fillStyle = '#475569';
    ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(isCod ? 'Tambahan Ongkir (COD)' : 'Tambahan Ongkir Sesi Ini', padX + 16, tY);
  } else {
    ctx.fillStyle = '#475569';
    ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(isCod ? 'Ongkos Kirim (COD / Ketemuan)' : 'Ongkos Kirim', padX + 16, tY);
  }
  ctx.fillStyle = '#0F172A';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  const ongkirStr = formatRupiah(ongkirSesiIni);
  ctx.fillText(ongkirStr, width - padX - 16 - ctx.measureText(ongkirStr).width, tY);

  tY += 14;
  ctx.strokeStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.moveTo(padX + 16, tY);
  ctx.lineTo(width - padX - 16, tY);
  ctx.stroke();

  tY += 26;
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('TOTAL TAGIHAN', padX + 16, tY);
  ctx.fillStyle = '#1D4ED8';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  const grandStr = formatRupiah(totalTagihan);
  ctx.fillText(grandStr, width - padX - 16 - ctx.measureText(grandStr).width, tY);

  curY += totalsHeight + 20;

  // Bank Info Box
  ctx.fillStyle = '#EFF6FF';
  ctx.strokeStyle = '#BFDBFE';
  ctx.beginPath();
  ctx.roundRect(padX, curY, contentWidth, bankBoxHeight, 10);
  ctx.fill();
  ctx.stroke();

  let bkY = curY + 24;
  ctx.fillStyle = '#1E40AF';
  ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('REKENING PEMBAYARAN', padX + 16, bkY);
  bkY += 22;
  ctx.fillStyle = '#0F172A';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  bankLines.forEach((line) => {
    ctx.fillText(line, padX + 16, bkY);
    bkY += 21;
  });

  curY += bankBoxHeight + 22;

  // Footer
  if (footerLines.length > 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = '400 12px "Plus Jakarta Sans", sans-serif';
    footerLines.forEach((line) => {
      ctx.fillText(line, padX, curY);
      curY += 18;
    });
  }

  return canvas;
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: 'image/png' | 'image/jpeg',
  quality = 0.94
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const fallbackFromDataUrl = () => {
      try {
        const dataUrl = canvas.toDataURL(mime, quality);
        const [header, base64] = dataUrl.split(',');
        const detectedMime = header.match(/:(.*?);/)?.[1] || mime;
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        resolve(new Blob([bytes], { type: detectedMime }));
      } catch (err) {
        reject(err);
      }
    };

    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
            return;
          }
          fallbackFromDataUrl();
        },
        mime,
        quality
      );
      return;
    }

    fallbackFromDataUrl();
  });
}
