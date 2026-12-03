import { describe, expect, it } from 'vitest';

import { isValidImageDataUri, resizeToFit } from '@/logic/image';

describe('resizeToFit', () => {
  it('ne touche pas une image assez petite', () => {
    expect(resizeToFit(1600, 900)).toBeNull();
  });

  it('borne le plus grand côté', () => {
    expect(resizeToFit(4000, 3000)).toEqual({ width: 1600 });
    expect(resizeToFit(1080, 2400)).toEqual({ height: 1600 });
  });
});

describe('isValidImageDataUri', () => {
  it('n’accepte qu’une image en base64', () => {
    expect(isValidImageDataUri('data:image/jpeg;base64,/9j/4AAQ==')).toBe(true);
    expect(isValidImageDataUri('https://example.com/a.jpg')).toBe(false);
    expect(isValidImageDataUri('data:text/html;base64,PGI+')).toBe(false);
  });
});
