package zeno.linktofile;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** Turns a Pixiv animation, a ZIP of pictures, into an MP4 or a GIF that fits the upload limit. */
final class Ugoira {
    static final String AVC = "video/avc";
    private static final long KEEP_MS = 3600 * 1000L;

    final ZipFile zip;
    final List<ZipEntry> pictures = new ArrayList<>();
    final List<Long> startUs = new ArrayList<>(); // one per picture
    long endUs;
    int width, height;

    private Ugoira(ZipFile zip) { this.zip = zip; }

    /** urls: one per line, best first. frames: "name:milliseconds", one per line. A size of 0 means that it can't fit. */
    static Map<String, Object> convert(Context context, String kind, String urls, String agent, String frames, long limit, long maxZip, LinkToFile.Job job) throws Exception {
        File folder = new File(context.getCacheDir(), "zeno-link-to-file");
        folder.mkdirs();
        File[] old = folder.listFiles();
        if (old != null) for (File file : old) if (System.currentTimeMillis() - file.lastModified() > KEEP_MS) file.delete();

        File zip = File.createTempFile("ugoira", ".zip", folder), target = File.createTempFile("ugoira", "." + kind, folder);
        boolean done = false;
        try {
            Map<String, Object> result = new HashMap<>();
            result.put("url", Download.fetch(urls.split("\n"), agent, zip, maxZip, job));
            job.progress = 1;
            try (ZipFile file = new ZipFile(zip)) {
                Ugoira ugoira = new Ugoira(file);
                ugoira.read(frames);
                done = kind.equals("gif") ? Gif.encode(ugoira, target, limit, job) : ugoira.encode(target, limit, job);
            }
            result.put("uri", "file://" + target.getAbsolutePath());
            result.put("size", done ? (double) target.length() : 0d);
            return result;
        } finally {
            zip.delete();
            if (!done) target.delete();
        }
    }

    private void read(String frames) throws IOException {
        ZipEntry last = null;
        for (String line : frames.split("\n")) {
            int colon = line.lastIndexOf(':');
            ZipEntry entry = zip.getEntry(line.substring(0, colon));
            if (entry == null) continue;
            // The same picture twice in a row just stays longer.
            if (last == null || entry.getCrc() != last.getCrc() || entry.getSize() != last.getSize()) {
                pictures.add(entry);
                startUs.add(endUs);
                last = entry;
            }
            endUs += Math.max(10, Long.parseLong(line.substring(colon + 1))) * 1000;
        }
        if (last == null) throw new IOException("No picture");
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        try (InputStream in = zip.getInputStream(pictures.get(0))) { BitmapFactory.decodeStream(in, null, bounds); }
        width = bounds.outWidth;
        height = bounds.outHeight;
        if (width < 16 || height < 16) throw new IOException("Unreadable picture");
    }

    /** Tries every H.264 encoder of the phone, the chip first, and a smaller picture when none takes this size. */
    private boolean encode(File target, long limit, LinkToFile.Job job) throws Exception {
        Exception last = new IOException("No H.264 encoder");
        for (double scale : new double[] {1, 0.75, 0.5}) {
            int w = scale == 1 ? width & ~1 : (int) (width * scale) & ~15, h = scale == 1 ? height & ~1 : (int) (height * scale) & ~15;
            for (MediaCodecInfo info : new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos()) {
                if (!info.isEncoder() || !Arrays.asList(info.getSupportedTypes()).contains(AVC)) continue;
                MediaCodecInfo.VideoCapabilities can = info.getCapabilitiesForType(AVC).getVideoCapabilities();
                if (w < 16 || h < 16 || !can.isSizeSupported(w, h)) continue;
                try {
                    return fit(info.getName(), can, w, h, target, limit, job);
                } catch (Exception e) {
                    if (job.cancelled) throw e;
                    last = e;
                }
            }
        }
        throw last;
    }

    private boolean fit(String codec, MediaCodecInfo.VideoCapabilities can, int w, int h, File target, long limit, LinkToFile.Job job) throws Exception {
        double seconds = endUs / 1e6;
        double wanted = Math.max(3e6, 0.5 * w * h * pictures.size() / seconds);
        double bitrate = Math.min(wanted, limit * 8 * 0.9 / seconds);
        for (int attempt = 0; attempt < 4; attempt++) {
            job.progress = 1;
            int rate = can.getBitrateRange().clamp((int) bitrate);
            double size = new Encoder(this, codec, w, h, rate, job).run(target, limit);
            if (size <= limit) return true;
            bitrate = rate * Math.max(0.2, 0.85 * limit / size);
        }
        return false;
    }

    /** Safe to call from several threads, like the two below. */
    private Bitmap load(int index, int w, int h) throws IOException {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = w * 2 <= width ? 2 : 1;
        Bitmap bitmap;
        try (InputStream in = zip.getInputStream(pictures.get(index))) { bitmap = BitmapFactory.decodeStream(in, null, options); }
        if (bitmap == null) throw new IOException("Unreadable picture");
        int extraW = bitmap.getWidth() - w, extraH = bitmap.getHeight() - h;
        // One pixel too many is left out, for the encoders that only take even sizes.
        if (extraW >= 0 && extraW <= 1 && extraH >= 0 && extraH <= 1) return bitmap;
        Bitmap scaled = Bitmap.createScaledBitmap(bitmap, w, h, true);
        bitmap.recycle();
        return scaled;
    }

    int[] pixels(int index, int w, int h) throws IOException {
        Bitmap bitmap = load(index, w, h);
        int[] out = new int[w * h];
        bitmap.getPixels(out, 0, w, 0, 0, w, h);
        bitmap.recycle();
        return out;
    }

    /** One picture as Y, then U, then V. */
    byte[] picture(int index, int w, int h) throws IOException {
        Bitmap bitmap = load(index, w, h);
        byte[] out = new byte[w * h * 3 / 2];
        int[] rows = new int[w * 2];
        int u = w * h, v = u + u / 4;
        // BT.709 for HD, BT.601 below: what players assume. The encoder writes it in the file too.
        int[] m = Encoder.hd(w, h) ? new int[] {47, 157, 16, -26, -86, 112, 112, -102, -10} : new int[] {66, 129, 25, -38, -74, 112, 112, -94, -18};
        for (int y = 0; y < h; y += 2) {
            bitmap.getPixels(rows, 0, w, 0, y, w, 2);
            for (int x = 0; x < w; x += 2) {
                int red = 0, green = 0, blue = 0;
                for (int k = 0; k < 4; k++) {
                    int row = k >> 1, column = x + (k & 1), color = rows[row * w + column];
                    int r = color >> 16 & 255, g = color >> 8 & 255, b = color & 255;
                    out[(y + row) * w + column] = (byte) ((m[0] * r + m[1] * g + m[2] * b + 128 >> 8) + 16);
                    red += r; green += g; blue += b;
                }
                out[u++] = (byte) ((m[3] * red + m[4] * green + m[5] * blue + 512 >> 10) + 128);
                out[v++] = (byte) ((m[6] * red + m[7] * green + m[8] * blue + 512 >> 10) + 128);
            }
        }
        bitmap.recycle();
        return out;
    }
}
