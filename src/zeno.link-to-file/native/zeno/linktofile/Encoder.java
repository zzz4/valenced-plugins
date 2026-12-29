package zeno.linktofile;

import android.media.Image;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.os.Build;
import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.ArrayDeque;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/** One pass through the phone's video encoder, while other threads prepare the next pictures. */
final class Encoder {
    private static final long WAIT_US = 5000, STALLED_NS = 10_000_000_000L;

    private final Ugoira source;
    private final String codec;
    private final int width, height, bitrate;
    private final LinkToFile.Job job;

    Encoder(Ugoira source, String codec, int width, int height, int bitrate, LinkToFile.Job job) {
        this.source = source;
        this.codec = codec;
        this.width = width;
        this.height = height;
        this.bitrate = bitrate;
        this.job = job;
    }

    static boolean hd(int width, int height) { return Math.min(width, height) >= 720; }

    /** Returns the size of the file, or an estimate over the limit when it stopped early. */
    double run(File target, long limit) throws Exception {
        final int count = source.pictures.size();
        MediaFormat format = MediaFormat.createVideoFormat(Ugoira.AVC, width, height);
        format.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible);
        format.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
        format.setInteger(MediaFormat.KEY_FRAME_RATE, (int) Math.max(1, Math.min(60, Math.round(count * 1e6 / source.endUs))));
        format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 5);
        format.setInteger("color-standard", hd(width, height) ? 1 : 4);
        format.setInteger("color-range", 2);
        format.setInteger("color-transfer", 3);

        int threads = Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors()));
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        ArrayDeque<Future<byte[]>> ready = new ArrayDeque<>();
        MediaCodec encoder = null;
        MediaMuxer muxer = null;
        boolean writing = false;
        try {
            encoder = MediaCodec.createByCodecName(codec);
            encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            encoder.start();
            muxer = new MediaMuxer(target.getPath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            int asked = 0, sent = 0, written = 0, track = -1;
            long size = 0, moved = System.nanoTime();
            boolean fed = false, done = false;
            while (!done) {
                if (job.cancelled) throw new IOException("Cancelled");
                if (System.nanoTime() - moved > STALLED_NS) throw new IOException("The encoder stopped answering");
                while (asked < count && ready.size() <= threads) {
                    final int next = asked++;
                    ready.add(pool.submit(new Callable<byte[]>() {
                        @Override public byte[] call() throws Exception { return source.picture(next, width, height); }
                    }));
                }
                int index = fed ? -1 : encoder.dequeueInputBuffer(0);
                if (index >= 0) {
                    if (sent < count) {
                        byte[] picture = ready.remove().get();
                        int capacity = encoder.getInputBuffer(index).capacity();
                        fill(encoder.getInputImage(index), picture);
                        encoder.queueInputBuffer(index, 0, capacity, source.startUs.get(sent++), 0);
                    } else {
                        encoder.queueInputBuffer(index, 0, 0, source.endUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                        fed = true;
                    }
                    moved = System.nanoTime();
                }
                index = encoder.dequeueOutputBuffer(info, WAIT_US);
                if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    track = muxer.addTrack(encoder.getOutputFormat());
                    muxer.start();
                    writing = true;
                } else if (index >= 0) {
                    done = (info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0;
                    if (info.size > 0 && (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                        muxer.writeSampleData(track, encoder.getOutputBuffer(index), info);
                        size += info.size;
                        written++;
                        job.progress = 1 + written / (double) count;
                    }
                    encoder.releaseOutputBuffer(index, false);
                    moved = System.nanoTime();
                    // At least one more byte than allowed, whatever the pictures still to come.
                    if (size > limit) return Math.max(limit + 1d, size * (double) count / written);
                }
            }
            // A dropped picture only makes the one before it last longer.
            if (written < count * 0.9) throw new IOException("The encoder dropped pictures");
            if (Build.VERSION.SDK_INT >= 26) {
                // How long the last picture stays.
                info.set(0, 0, source.endUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                muxer.writeSampleData(track, ByteBuffer.allocate(0), info);
            }
            muxer.stop();
            writing = false;
            return target.length();
        } finally {
            pool.shutdownNow();
            if (encoder != null) encoder.release();
            // Stopping a half-written file can throw, and hides the real error.
            if (muxer != null) try { if (writing) muxer.stop(); muxer.release(); } catch (RuntimeException ignored) { }
        }
    }

    /** Every phone has its own layout for the three planes. */
    private void fill(Image image, byte[] picture) throws IOException {
        if (image == null) throw new IOException("No input picture");
        Image.Plane[] planes = image.getPlanes();
        int from = 0;
        for (int p = 0; p < 3; p++) {
            int w = p == 0 ? width : width / 2, h = p == 0 ? height : height / 2;
            int step = planes[p].getPixelStride(), stride = planes[p].getRowStride();
            ByteBuffer out = planes[p].getBuffer();
            byte[] row = new byte[(w - 1) * step + 1];
            for (int y = 0; y < h; y++, from += w) {
                out.position(y * stride);
                if (step == 1) {
                    out.put(picture, from, w);
                    continue;
                }
                // U and V share their rows: keep what the other one wrote.
                out.get(row);
                for (int x = 0; x < w; x++) row[x * step] = picture[from + x];
                out.position(y * stride);
                out.put(row);
            }
        }
    }
}
