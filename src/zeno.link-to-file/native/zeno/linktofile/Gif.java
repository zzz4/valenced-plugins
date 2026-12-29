package zeno.linktofile;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/** Writes a GIF where each picture only repaints what moved, with 255 colors chosen for it. */
final class Gif {
    private static final int CLEAR = 256, END = CLEAR + 1, TRANSPARENT = 255;
    private static final int SAME = 15; // sum of the three color differences nobody sees

    private final Ugoira source;
    private final int width, height;
    private final LinkToFile.Job job;
    private byte[] out = new byte[1 << 20];
    private int size;

    private Gif(Ugoira source, int width, int height, LinkToFile.Job job) {
        this.source = source;
        this.width = width;
        this.height = height;
        this.job = job;
    }

    /** Full size when it fits, or the largest size that does. */
    static boolean encode(Ugoira source, File target, long limit, LinkToFile.Job job) throws Exception {
        double pixels = (double) source.width * source.height * source.pictures.size();
        // Even a simple drawing rarely takes less than 0.06 byte per pixel: skip the sizes that have no chance.
        double scale = Math.min(1, Math.sqrt(limit / (0.06 * pixels)));
        for (int attempt = 0; attempt < 7; attempt++) {
            int w = (int) Math.round(source.width * scale), h = (int) Math.round(source.height * scale);
            if (w < 16 || h < 16) return false;
            job.progress = 1;
            Gif gif = new Gif(source, w, h, job);
            double size = gif.run(limit);
            if (size <= limit) {
                try (FileOutputStream file = new FileOutputStream(target)) { file.write(gif.out, 0, gif.size); }
                return true;
            }
            scale *= Math.max(0.4, Math.sqrt(0.9 * limit / size));
        }
        return false;
    }

    /** What to repaint: a rectangle, where the pixels that stay are -1. */
    private static final class Patch {
        int x, y, w, h, startCs;
        int[] pixels;
        byte[] palette, data;
    }

    /** Returns the size, or an estimate over the limit when it stopped early. */
    private double run(long limit) throws Exception {
        text("GIF89a");
        u16(width);
        u16(height);
        write(0x70, 0, 0, 0x21, 0xff, 11);
        text("NETSCAPE2.0");
        write(3, 1, 0, 0, 0);

        int threads = Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors()));
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        try {
            ArrayDeque<Future<int[]>> pictures = new ArrayDeque<>();
            ArrayDeque<Future<Patch>> patches = new ArrayDeque<>();
            int[] shown = new int[width * height];
            Arrays.fill(shown, -1);
            int count = source.pictures.size(), asked = 0, seen = 0, written = 0, lastCs = 0, delayAt = -1, startedCs = 0;
            while (seen < count || !patches.isEmpty()) {
                if (job.cancelled) throw new IOException("Cancelled");
                while (asked < count && pictures.size() < threads) {
                    final int next = asked++;
                    pictures.add(pool.submit(new Callable<int[]>() {
                        @Override public int[] call() throws Exception { return source.pixels(next, width, height); }
                    }));
                }
                if (seen < count && patches.size() < threads) {
                    int[] picture = pictures.remove().get();
                    int startCs = (int) Math.round(source.startUs.get(seen) / 1e4);
                    // Players slow down what lasts less than 2 hundredths of a second.
                    final Patch patch = seen > 0 && startCs - lastCs < 2 ? null : difference(shown, picture);
                    seen++;
                    if (patch == null) continue;
                    patch.startCs = lastCs = startCs;
                    patches.add(pool.submit(new Callable<Patch>() {
                        @Override public Patch call() { compress(patch); return patch; }
                    }));
                    continue;
                }
                Patch patch = patches.remove().get();
                if (delayAt >= 0) delay(delayAt, patch.startCs - startedCs);
                startedCs = patch.startCs;
                write(0x21, 0xf9, 4, 0x05);
                delayAt = size;
                u16(0); // known once the next one starts
                write(TRANSPARENT, 0, 0x2c);
                u16(patch.x);
                u16(patch.y);
                u16(patch.w);
                u16(patch.h);
                write(0x87);
                write(patch.palette, patch.palette.length);
                write(patch.data, patch.data.length);
                written++;
                double part = (seen - patches.size()) / (double) count;
                job.progress = 1 + part;
                if (size > limit) return Math.max(limit + 1d, size / part);
            }
            if (written == 0) throw new IOException("No picture");
            delay(delayAt, (int) Math.round(source.endUs / 1e4) - startedCs);
            write(0x3b);
            return size;
        } finally {
            pool.shutdownNow();
        }
    }

    private void delay(int at, int length) {
        length = Math.max(2, Math.min(65535, length));
        out[at] = (byte) length;
        out[at + 1] = (byte) (length >> 8);
    }

    /** Compares with what is on screen and updates it. Null when nothing moved. */
    private Patch difference(int[] shown, int[] picture) {
        int left = width, right = -1, top = height, bottom = -1;
        for (int i = 0, y = 0; y < height; y++) {
            for (int x = 0; x < width; x++, i++) {
                int a = shown[i], b = picture[i] & 0xffffff;
                if (a >= 0 && Math.abs((a >> 16) - (b >> 16)) + Math.abs((a >> 8 & 255) - (b >> 8 & 255)) + Math.abs((a & 255) - (b & 255)) <= SAME) {
                    picture[i] = -1;
                    continue;
                }
                shown[i] = picture[i] = b;
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = y;
            }
        }
        if (right < 0) return null;
        Patch patch = new Patch();
        patch.x = left;
        patch.y = top;
        patch.w = right - left + 1;
        patch.h = bottom - top + 1;
        patch.pixels = new int[patch.w * patch.h];
        for (int y = 0; y < patch.h; y++) System.arraycopy(picture, (top + y) * width + left, patch.pixels, y * patch.w, patch.w);
        return patch;
    }

    private static void compress(Patch patch) {
        int[] palette = palette(patch.pixels);
        patch.palette = new byte[768];
        for (int i = 0; i < palette.length; i++) for (int c = 0; c < 3; c++) patch.palette[i * 3 + c] = (byte) (palette[i] >> 16 - 8 * c);
        patch.data = lzw(dither(patch.pixels, patch.w, patch.h, palette));
        patch.pixels = null;
    }

    /** The colors that suit these pixels best: the most varied group is split until there are 255, then each color moves to the middle of its pixels. */
    private static int[] palette(int[] pixels) {
        // Colors grouped by their 5 highest bits: how many, then the sums of red, green and blue.
        long[] sums = new long[32768 * 4];
        for (int p : pixels) {
            if (p < 0) continue;
            int bin = (p >> 9 & 0x7c00 | p >> 6 & 0x3e0 | p >> 3 & 0x1f) * 4;
            sums[bin]++;
            sums[bin + 1] += p >> 16;
            sums[bin + 2] += p >> 8 & 255;
            sums[bin + 3] += p & 255;
        }
        int bins = 0;
        for (int i = 0; i < sums.length; i += 4) if (sums[i] > 0) bins++;
        float[][] color = new float[bins][];
        for (int i = 0, k = 0; i < sums.length; i += 4) {
            float n = sums[i];
            if (n > 0) color[k++] = new float[] {sums[i + 1] / n, sums[i + 2] / n, sums[i + 3] / n, n};
        }

        int[] from = new int[256], to = new int[256], axis = new int[256];
        double[] spread = new double[256], middle = new double[256];
        to[0] = bins;
        int boxes = 1;
        measure(color, 0, bins, 0, axis, spread, middle);
        while (boxes < TRANSPARENT) {
            int box = 0;
            for (int i = 1; i < boxes; i++) if (spread[i] > spread[box]) box = i;
            if (spread[box] <= 0) break;
            int a = from[box], b = to[box];
            while (a < b) {
                if (color[a][axis[box]] <= middle[box]) { a++; continue; }
                float[] swap = color[a];
                color[a] = color[--b];
                color[b] = swap;
            }
            if (a == from[box] || a == to[box]) { spread[box] = 0; continue; }
            from[boxes] = a;
            to[boxes] = to[box];
            to[box] = a;
            measure(color, from[box], to[box], box, axis, spread, middle);
            measure(color, from[boxes], to[boxes], boxes, axis, spread, middle);
            boxes++;
        }

        double[][] total = new double[boxes][4];
        for (int i = 0; i < boxes; i++) for (int k = from[i]; k < to[i]; k++) add(total[i], color[k]);
        int[] palette = average(total, new int[boxes]);
        for (int pass = 0; pass < 2; pass++) {
            total = new double[boxes][4];
            for (float[] c : color) add(total[nearest(palette, Math.round(c[0]), Math.round(c[1]), Math.round(c[2]))], c);
            palette = average(total, palette);
        }
        return palette;
    }

    private static void measure(float[][] color, int from, int to, int box, int[] axis, double[] spread, double[] middle) {
        double most = 0;
        for (int c = 0; c < 3; c++) {
            double n = 0, sum = 0, squares = 0;
            for (int k = from; k < to; k++) {
                double weight = color[k][3], value = color[k][c];
                n += weight;
                sum += weight * value;
                squares += weight * value * value;
            }
            // The eye sees green best, then red.
            double variance = (squares - sum * sum / n) * (c == 1 ? 4 : c == 0 ? 2 : 1);
            if (to - from > 1 && variance > most) {
                most = variance;
                axis[box] = c;
                middle[box] = sum / n;
            }
        }
        spread[box] = most;
    }

    private static void add(double[] total, float[] color) {
        for (int c = 0; c < 3; c++) total[c] += color[c] * (double) color[3];
        total[3] += color[3];
    }

    private static int[] average(double[][] total, int[] before) {
        int[] palette = before.clone();
        for (int i = 0; i < total.length; i++) {
            double n = total[i][3];
            if (n > 0) palette[i] = (int) Math.round(total[i][0] / n) << 16 | (int) Math.round(total[i][1] / n) << 8 | (int) Math.round(total[i][2] / n);
        }
        return palette;
    }

    private static int nearest(int[] palette, int r, int g, int b) {
        int best = 0, least = Integer.MAX_VALUE;
        for (int i = 0; i < palette.length; i++) {
            int p = palette[i], dr = (p >> 16) - r, dg = (p >> 8 & 255) - g, db = (p & 255) - b, distance = 2 * dr * dr + 4 * dg * dg + db * db;
            if (distance < least) { least = distance; best = i; }
        }
        return best;
    }

    /** Floyd and Steinberg: each pixel hands the error of its color over to its neighbors. */
    private static byte[] dither(int[] pixels, int w, int h, int[] palette) {
        byte[] out = new byte[pixels.length];
        short[] known = new short[1 << 18]; // nearest color + 1, by the 6 highest bits
        int[] now = new int[(w + 2) * 3], below = new int[(w + 2) * 3], rgb = new int[3];
        for (int y = 0, i = 0; y < h; y++) {
            for (int x = 0; x < w; x++, i++) {
                int p = pixels[i], e = (x + 1) * 3;
                if (p < 0) { out[i] = (byte) TRANSPARENT; continue; }
                for (int c = 0; c < 3; c++) rgb[c] = Math.max(0, Math.min(255, (p >> 16 - 8 * c & 255) + (now[e + c] >> 4)));
                int key = rgb[0] >> 2 << 12 | rgb[1] >> 2 << 6 | rgb[2] >> 2;
                if (known[key] == 0) known[key] = (short) (nearest(palette, rgb[0], rgb[1], rgb[2]) + 1);
                int index = known[key] - 1;
                out[i] = (byte) index;
                for (int c = 0; c < 3; c++) {
                    int error = rgb[c] - (palette[index] >> 16 - 8 * c & 255);
                    now[e + 3 + c] += error * 7;
                    below[e - 3 + c] += error * 3;
                    below[e + c] += error * 5;
                    below[e + 3 + c] += error;
                }
            }
            int[] swap = now;
            now = below;
            below = swap;
            Arrays.fill(below, 0);
        }
        return out;
    }

    /** GIF's own compression, already cut into its blocks of 255 bytes. */
    private static byte[] lzw(byte[] indexes) {
        byte[] out = new byte[indexes.length * 2 + 1024];
        int[] keys = new int[8192];
        short[] codes = new short[8192];
        Arrays.fill(keys, -1);
        out[0] = 8;
        int size = 2, block = 1, bits = CLEAR, held = 9, width = 9, next = END + 1, prefix = indexes[0] & 255;
        for (int i = 1; i <= indexes.length + 1; i++) {
            int code = prefix;
            if (i < indexes.length) {
                int value = indexes[i] & 255, key = prefix << 8 | value, slot = (key * 0x9E3779B1) >>> 19;
                while (keys[slot] >= 0 && keys[slot] != key) slot = slot + 1 & 8191;
                if (keys[slot] == key) { prefix = codes[slot]; continue; }
                prefix = value;
                if (next < 4096) { keys[slot] = key; codes[slot] = (short) next; }
            } else if (i > indexes.length) code = END;
            bits |= code << held;
            held += width;
            // The reader learns each code one step late: the width grows once the last code that fits was used.
            boolean clear = false;
            if (next == 4096) clear = i < indexes.length;
            else if (next++ == 1 << width && width < 12) width++;
            for (;;) {
                while (held >= 8) {
                    if (size - block == 256) { out[block] = (byte) 255; block = size++; }
                    out[size++] = (byte) bits;
                    bits >>>= 8;
                    held -= 8;
                }
                if (!clear) break;
                bits |= CLEAR << held;
                held += width;
                width = 9;
                next = END + 1;
                Arrays.fill(keys, -1);
                clear = false;
            }
        }
        if (held > 0) {
            if (size - block == 256) { out[block] = (byte) 255; block = size++; }
            out[size++] = (byte) bits;
        }
        out[block] = (byte) (size - block - 1);
        out[size++] = 0;
        return Arrays.copyOf(out, size);
    }

    private void write(byte[] data, int count) {
        if (size + count > out.length) out = Arrays.copyOf(out, Math.max(out.length * 2, size + count));
        System.arraycopy(data, 0, out, size, count);
        size += count;
    }

    private void write(int... values) {
        byte[] data = new byte[values.length];
        for (int i = 0; i < data.length; i++) data[i] = (byte) values[i];
        write(data, data.length);
    }

    private void u16(int value) { write(value, value >> 8); }

    private void text(String value) { for (int i = 0; i < value.length(); i++) write(value.charAt(i)); }
}
