// The done check for emails (2 Dec, Alex: the paid email, "a check mark… on the right side of the price"): the app's
// DoneCheck (components/DoneCheck.tsx) as a PNG, as mail apps draw no SVG. Green #2f7a3f, a 1.5px ring and a 1.6px
// check on a 32px ring, drawn at 3x, shown at 32 × 32.
//   node brand/build-email-check.mjs  →  public/brand/email-check.png
import sharp from "sharp";

const S = 3;
const size = 32;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size * S}" height="${size * S}" viewBox="0 0 ${size} ${size}">
<circle cx="16" cy="16" r="15.25" fill="none" stroke="#2f7a3f" stroke-width="1.5"/>
<g transform="translate(9 9) scale(${14 / 24})"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="#2f7a3f" stroke-width="${1.6 * (24 / 14)}" stroke-linecap="round" stroke-linejoin="round"/></g>
</svg>`;
await sharp(Buffer.from(svg)).png().toFile("public/brand/email-check.png");
console.log("public/brand/email-check.png", size, "x", size, "(1x)");
