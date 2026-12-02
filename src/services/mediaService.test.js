import { test, expect, spyOn } from 'bun:test';
import { MediaService } from './mediaService.ts';

test('Streak stories upload the original PNG without shrinking or compressing it', async () => {
  const original = new File(['lossless capture'], 'streak.png', { type: 'image/png' });
  const upload = spyOn(MediaService, 'uploadFile').mockResolvedValue('stored-streak');
  const compress = spyOn(MediaService, 'compressImage');
  try {
    expect(await MediaService.uploadStreakMedia(original)).toBe('stored-streak');
    expect(upload).toHaveBeenCalledWith(original, 'stories', 'streaks');
    expect(compress).not.toHaveBeenCalled();
  } finally {
    upload.mockRestore();
    compress.mockRestore();
  }
});