import sharp from 'sharp';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const logoPath = join(root, 'images', 'logo.png');
const logo = readFileSync(logoPath);

await sharp(logo)
  .resize(700, 700, { fit: 'inside' })
  .png()
  .toFile(join(root, 'images', 'logo.png'));

console.log('logo.png updated from Emam Food Distribution logo');
