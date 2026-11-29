import { jsPDF } from 'jspdf';
import { buildExportFilename } from './exportFilename';
import { formatRupiah } from './format';

export interface ShippingLabelItem {
  id_trx: string;
  nama_item: string;
  qty: number;
  harga_satuan: number;
  subtotal: number;
  sourceLabel: string;
  isParked?: boolean;
}

export interface ShippingLabelData {
  username_ig: string;
  senderName: string;
  senderPhone: string;
  receiverName: string;
  receiverPhone: string;
  receiverAddress: string;
  items: ShippingLabelItem[];
  hidePrices: boolean;
  labelTitle: string;
  isCod?: boolean;
}

export function downloadShippingLabelPdf(data: ShippingLabelData): string {
  // Exact A6 portrait size: 105mm x 148mm
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a6',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 105
  const pageHeight = doc.internal.pageSize.getHeight(); // 148
  const margin = 5;
  const contentWidth = pageWidth - margin * 2; // 95mm
  let y = margin;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - margin) {
      doc.addPage('a6', 'portrait');
      y = margin;
    }
  };

  // Top Header Bar
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.line(margin, y, pageWidth - margin, y);
  y += 3.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('RESI PACKING · A6', margin, y);

  doc.setFontSize(7.5);
  doc.text(data.labelTitle.toUpperCase(), pageWidth - margin, y, { align: 'right' });
  y += 2;

  doc.setLineWidth(0.25);
  doc.line(margin, y, pageWidth - margin, y);
  y += 4;

  // PENGIRIM Section
  const senderStartY = y;
  const codReserveWidth = data.isCod ? 28 : 0;
  const senderTextMaxWidth = contentWidth - codReserveWidth;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text('PENGIRIM', margin, y);
  y += 3.3;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  const senderLines = doc.splitTextToSize(data.senderName || '-', senderTextMaxWidth);
  doc.text(senderLines, margin, y);
  y += senderLines.length * 3.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(`WA Toko: ${data.senderPhone || '-'}`, margin, y);
  const senderLastBaselineY = y;
  y += 3.5;

  if (data.isCod) {
    const blockTop = senderStartY - 2.3;
    const blockBottom = senderLastBaselineY + 1.1;
    const blockHeight = Math.max(10.5, blockBottom - blockTop);
    const codBoxWidth = 25;
    const codBoxX = pageWidth - margin - codBoxWidth;

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.roundedRect(codBoxX, blockTop, codBoxWidth, blockHeight, 1, 1, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.setTextColor(15, 23, 42);
    const codTextY = blockTop + blockHeight / 2 + 2.6;
    doc.text('COD', codBoxX + codBoxWidth / 2, codTextY, { align: 'center' });
  }

  // Divider
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.2);
  doc.line(margin, y, pageWidth - margin, y);
  y += 3.5;

  // PENERIMA Box
  const receiverTitle = `PENERIMA${data.username_ig ? ` (@${data.username_ig})` : ''}`;
  const receiverNameText = data.receiverName || '-';
  const receiverPhoneText = `WA: ${data.receiverPhone || '-'}`;
  const addressLines = doc.splitTextToSize(
    data.receiverAddress || 'Alamat lengkap belum diisi',
    contentWidth - 4
  );
  const receiverNameLines = doc.splitTextToSize(receiverNameText, contentWidth - 4);
  const boxHeight =
    4 +
    receiverNameLines.length * 4.2 +
    3.8 +
    addressLines.length * 3.5 +
    2.5;

  doc.setDrawColor(30, 41, 59);
  doc.setFillColor(248, 250, 252);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentWidth, boxHeight, 1.5, 1.5, 'FD');

  let boxY = y + 3.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(receiverTitle, margin + 2, boxY);
  boxY += 4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(receiverNameLines, margin + 2, boxY);
  boxY += receiverNameLines.length * 4.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text(receiverPhoneText, margin + 2, boxY);
  boxY += 3.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(30, 41, 59);
  doc.text(addressLines, margin + 2, boxY);

  y += boxHeight + 4;

  // DAFTAR ITEM Header
  const totalQty = data.items.reduce((s, item) => s + item.qty, 0);
  const totalHarga = data.items.reduce((s, item) => s + item.subtotal, 0);

  ensureSpace(10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(15, 23, 42);
  doc.text(`DAFTAR ITEM (${data.items.length} baris · ${totalQty} pcs)`, margin, y);
  if (!data.hidePrices) {
    doc.text('HARGA', pageWidth - margin, y, { align: 'right' });
  }
  y += 2;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.25);
  doc.line(margin, y, pageWidth - margin, y);
  y += 3.5;

  // Items Loop
  data.items.forEach((item, idx) => {
    const nameWidth = data.hidePrices ? contentWidth - 10 : contentWidth - 26;
    const prefix = item.isParked ? '[Parkir] ' : '';
    const itemLines = doc.splitTextToSize(`${idx + 1}. ${prefix}${item.nama_item}`, nameWidth);
    const rowHeight = Math.max(4, itemLines.length * 3.3) + 1.4;

    ensureSpace(rowHeight + 2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(15, 23, 42);
    doc.text(itemLines, margin, y);

    if (data.hidePrices) {
      doc.setFont('helvetica', 'bold');
      doc.text(`${item.qty}x`, pageWidth - margin, y, { align: 'right' });
    } else {
      doc.setFont('helvetica', 'normal');
      doc.text(`${item.qty}x`, pageWidth - margin - 20, y, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(formatRupiah(item.subtotal), pageWidth - margin, y, { align: 'right' });
    }

    y += rowHeight;
  });

  // Totals Footer
  ensureSpace(14);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageWidth - margin, y);
  y += 4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(`Total Qty: ${totalQty} pcs`, margin, y);

  if (!data.hidePrices) {
    doc.setFontSize(8.5);
    doc.text(`Total: ${formatRupiah(totalHarga)}`, pageWidth - margin, y, { align: 'right' });
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('Harga disembunyikan', pageWidth - margin, y, { align: 'right' });
  }

  y += 4.5;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Harap rekam video unboxing saat paket dibuka. Terima kasih!',
    pageWidth / 2,
    y,
    { align: 'center' }
  );

  const fileName = buildExportFilename(['resi', 'a6', data.username_ig || 'buyer'], 'pdf');
  doc.save(fileName);
  return fileName;
}
