// The member bill PDF: the same page the old API made (three copies on one A4 page: Office, Member, Bank), drawn with the same sizes, colours and wording.
import PDFDocument from 'pdfkit';

export interface BillPdfData {
  branchName: string; branchAddress: string; phone: string; email: string; logoFile: string | null;
  account1: string | null; account2: string | null; notes: string | null;
  memberId: string; fullName: string | null; memberPhone: string | null; memberAddress: string | null;
  billId: number; billMonth: number | null; billYear: number | null; dueDate: Date | null;
  netPayable: number; prevMonthTotalBill: number; prevMonthPayment: number;
  facilities: { facilityName: string | null; facilityDescription: string | null; amount: number }[];
}

const COPIES = ['Office Copy', 'Member Copy', 'Bank Copy'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** .NET "N0": thousands separators, no decimals, halves away from zero. */
const n0 = (v: number) => { const r = v < 0 ? -Math.round(-v) : Math.round(v); return r.toLocaleString('en-US'); };
/** dd-MMM-yyyy (dates arrive as the database's wall-clock, held in UTC fields). */
const dmy = (d: Date | null) => (d ? `${String(d.getUTCDate()).padStart(2, '0')}-${MON[d.getUTCMonth()]}-${d.getUTCFullYear()}` : '');
const stripHtml = (h: string | null) => (h ? h.replace(/<.*?>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim() : '');

const PAGE_W = 595.28, MX = 25, MY = 15, W = PAGE_W - 2 * MX;
const BORDER = '#CBD5E1';

export function renderBillPdf(d: BillPdfData, logoPath: string | null): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0, info: { Title: `Bill ${d.memberId} ${d.billMonth}-${d.billYear}` } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    let y = MY;
    const txt = (t: string, x: number, yy: number, w: number, o: { size: number; bold?: boolean; italic?: boolean; color?: string; align?: 'left' | 'center' | 'right' }) => {
      doc.font(o.bold && o.italic ? 'Helvetica-BoldOblique' : o.bold ? 'Helvetica-Bold' : o.italic ? 'Helvetica-Oblique' : 'Helvetica').fontSize(o.size).fillColor(o.color ?? '#000000');
      doc.text(t, x, yy, { width: w, align: o.align ?? 'left', lineBreak: true });
    };
    const hOf = (t: string, w: number, size: number, bold = false) => { doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size); return t ? doc.heightOfString(t, { width: w }) : doc.currentLineHeight(); };
    const rect = (x: number, yy: number, w: number, h: number, fill?: string) => { if (fill) doc.rect(x, yy, w, h).fill(fill); };
    const line = (x1: number, y1: number, x2: number, y2: number) => doc.lineWidth(0.5).strokeColor(BORDER).moveTo(x1, y1).lineTo(x2, y2).stroke();
    const box = (x: number, yy: number, w: number, h: number) => doc.lineWidth(0.5).strokeColor(BORDER).rect(x, yy, w, h).stroke();

    const shown = d.facilities.filter((f) => f.amount > 0);
    const facTotal = shown.reduce((s, f) => s + f.amount, 0);
    let img: { w: number; h: number } | null = null;
    if (logoPath) { try { const o: any = (doc as any).openImage(logoPath); img = { w: 45, h: 45 * (o.height / o.width) }; } catch { img = null; } }

    COPIES.forEach((label, i) => {
      // --- head: logo, club name and address, copy label
      const textW = W - (img ? 55 : 0) - 90;
      const nameH = hOf(d.branchName ?? '', textW, 9.5, true);
      const addrH = d.branchAddress?.trim() ? hOf(d.branchAddress, textW, 7.5) : 0;
      const contact = `${d.phone} - ${d.email}`;
      const contH = hOf(contact, textW, 6.5);
      const textH = nameH + addrH + 1 + contH;
      const rowH = Math.max(img?.h ?? 0, textH);
      if (img) doc.image(logoPath!, MX, y + (rowH - img.h) / 2, { width: 45 });
      const tx = MX + (img ? 55 : 0);
      let ty = y + (rowH - textH) / 2;
      txt(d.branchName ?? '', tx, ty, textW, { size: 9.5, bold: true, color: '#000000' }); ty += nameH;
      if (addrH) { txt(d.branchAddress, tx, ty, textW, { size: 7.5, color: '#333333' }); ty += addrH; }
      ty += 1; txt(contact, tx, ty, textW, { size: 6.5, color: '#555555' });
      const lh = hOf(label, 90, 8.5, true);
      txt(label, MX + W - 90, y + (rowH - lh) / 2, 90, { size: 8.5, bold: true, italic: true, color: '#111111', align: 'right' });
      y += rowH + 6;

      // --- member and bill details, two columns
      const colW = (W - 15) / 2;
      const info = (items: [string, string][], x: number) => {
        let yy = y;
        for (const [k, v] of items) {
          const vh = hOf(v, colW - 75, 7.5, true), h = Math.max(vh, hOf(k + ':', 75, 7.5));
          txt(k + ':', x, yy, 75, { size: 7.5, color: '#444444' });
          txt(v ?? '', x + 75, yy, colW - 75, { size: 7.5, bold: true, color: '#111111' });
          yy += h + 1.5;
        }
        return yy - y;
      };
      const left = info([['Name', d.fullName ?? ''], ['Member Id', d.memberId], ['Phone No', d.memberPhone ?? ''], ['Address', d.memberAddress ?? '']], MX);
      const rightItems: [string, string][] = [['Due Date', dmy(d.dueDate)], ['Bill No', String(d.billId)], ['Challan Month', `${d.billMonth}-${d.billYear}`], ['A/C # 1', d.account1 ?? '']];
      if (d.account2?.trim()) rightItems.push(['A/C # 2', d.account2]);
      const right = info(rightItems, MX + colW + 15);
      y += Math.max(left, right) + 6;

      // --- the facilities table
      if (shown.length) {
        const n = shown.length + 1, cw = W / n;
        const names = shown.map((f) => f.facilityName ?? f.facilityDescription ?? '');
        const headH = Math.max(...names.map((t) => hOf(t, cw - 8, 7, true)), hOf('Total', cw - 8, 7, true)) + 8;
        const rowH2 = hOf('0', cw - 8, 7.5) + 8;
        rect(MX, y, cw * shown.length, headH, '#F1F5F9'); rect(MX + cw * shown.length, y, cw, headH, '#E2E8F0');
        rect(MX + cw * shown.length, y + headH, cw, rowH2, '#F8FAFC');
        names.forEach((t, k) => { txt(t, MX + k * cw + 4, y + 4, cw - 8, { size: 7, bold: true, align: 'center' }); line(MX + (k + 1) * cw, y, MX + (k + 1) * cw, y + headH + rowH2); });
        txt('Total', MX + shown.length * cw + 4, y + 4, cw - 8, { size: 7, bold: true, align: 'center' });
        shown.forEach((f, k) => txt(n0(f.amount), MX + k * cw + 4, y + headH + 4, cw - 8, { size: 7.5, align: 'center' }));
        txt(n0(facTotal), MX + shown.length * cw + 4, y + headH + 4, cw - 8, { size: 7.5, bold: true, align: 'center' });
        box(MX, y, W, headH + rowH2);
        y += headH + rowH2;
      }
      y += 4;

      // --- the four totals
      const cells: [string, string][] = [['Current Month Dues', n0(facTotal)], ['Previous Outstanding Dues', n0(d.prevMonthTotalBill)], ['Payment received during month', n0(d.prevMonthPayment)], ['Net Payable Amount', n0(d.netPayable)]];
      const cw4 = W / 4, labH = hOf('Xg', cw4 - 8, 5.5, true), valH = hOf('0', cw4 - 8, 8.5, true), sumH = 8 + labH + 1 + valH;
      cells.forEach(([k, v], j) => {
        const x = MX + j * cw4;
        txt(k, x + 4, y + 4, cw4 - 8, { size: 5.5, bold: true, color: '#64748B' });
        txt(v, x + 4, y + 4 + labH + 1, cw4 - 8, { size: 8.5, bold: true, color: '#0F172A' });
        line(x + cw4, y, x + cw4, y + sumH);
      });
      box(MX, y, W, sumH);
      y += sumH + 4;

      const note = stripHtml(d.notes);
      if (note) { txt(note, MX, y, W, { size: 7, italic: true, color: '#555555', align: 'center' }); y += hOf(note, W, 7); }
      y += 2;

      if (i < COPIES.length - 1) {
        y += 3;
        const dash = '- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -';
        txt(dash, MX, y, W, { size: 5.5, color: '#BBBBBB', align: 'center' });
        y += hOf(dash, W, 5.5) + 3;
      }
    });
    doc.end();
  });
}
