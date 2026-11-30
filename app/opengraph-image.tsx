import { ogImage, OG_SIZE } from '@/lib/ogImage';
import { TITLE } from '@/content/facts';

export const dynamic = 'force-static';
export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = `Carlos Beltran, ${TITLE}`;

export default function Image() {
  return ogImage(TITLE);
}
