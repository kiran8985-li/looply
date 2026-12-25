/**
 * A QR code as an inline SVG string.
 *
 * Behind a function of its own so the library is swappable (CLAUDE.md section 4), and SVG rather
 * than a PNG data URI because it stays sharp on a tablet at any size and costs no bytes to
 * encode. It is rendered on the server, so the card address never has to travel to the browser
 * as text that could be copied out of the page source by someone looking over the counter.
 */

import QRCode from "qrcode";

export type QrOptions = { size?: number };

export async function qrSvg(text: string, options: QrOptions = {}): Promise<string> {
  return QRCode.toString(text, {
    type: "svg",
    margin: 1,
    width: options.size ?? 260,
    // The card address is short, so the strongest error correction costs almost nothing and
    // survives a fingerprint on the tablet or a phone held at an angle.
    errorCorrectionLevel: "H",
    color: { dark: "#1c2a4aff", light: "#ffffffff" },
  });
}
