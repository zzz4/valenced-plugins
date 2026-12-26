package zeno.audioshrink;

import android.content.Context;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/** Turns any audio file Android can read into an .opus file that fits the upload limit. */
final class Converter {
    private static final int RATE = Encoder.RATE;
    // Parts of 20 s, each warmed up with the last 160 ms of the one before. Both are whole numbers of 20 ms packets.
    private static final int PART = 20 * RATE, WARM_UP = 8 * 960;
    private static final int STEREO_BITRATE = 160000, MONO_BITRATE = 96000, MIN_BITRATE = 24000;
    private static final long WAIT_US = 5000, STALLED_NS = 20_000_000_000L, KEEP_MS = 24 * 3600 * 1000L;

    /** The size in bytes and the length in seconds, 0 for what can't be read. */
    static Map<String, Object> info(Context context, String uri) throws IOException {
        ParcelFileDescriptor source = open(context, uri);
        Map<String, Object> result = new HashMap<>();
        double seconds = 0;
        MediaMetadataRetriever reader = new MediaMetadataRetriever();
        try {
            result.put("size", (double) Math.max(0, source.getStatSize()));
            reader.setDataSource(source.getFileDescriptor());
            String length = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            if (length != null) seconds = Long.parseLong(length) / 1000d;
        } catch (RuntimeException ignored) {
            // The size alone is enough to offer the conversion.
        }
        try { reader.release(); } catch (Exception ignored) { }
        source.close();
        result.put("seconds", seconds);
        return result;
    }

    static Map<String, Object> convert(Context context, String uri, long limit, AudioShrink.Job job) throws IOException {
        ParcelFileDescriptor source = open(context, uri);
        MediaExtractor extractor = new MediaExtractor();
        File target = null;
        boolean done = false;
        try {
            long size = source.getStatSize();
            extractor.setDataSource(source.getFileDescriptor());
            MediaFormat format = null;
            for (int i = 0; i < extractor.getTrackCount() && format == null; i++) {
                MediaFormat track = extractor.getTrackFormat(i);
                if (!track.getString(MediaFormat.KEY_MIME).startsWith("audio/")) continue;
                extractor.selectTrack(i);
                format = track;
            }
            if (format == null) throw new IOException("Android can't read this format");
            target = target(context);
            Map<String, String> tags = tags(source);
            // The encoder only aims at a bitrate: when it goes over the limit, aim lower by as much.
            double budget = limit * 0.92;
            for (int attempt = 0; attempt < 3; attempt++) {
                extractor.seekTo(0, MediaExtractor.SEEK_TO_CLOSEST_SYNC);
                new Converter(extractor, format, target, budget, tags, job).run();
                if (target.length() <= limit) break;
                budget *= 0.95 * limit / target.length();
            }
            if (target.length() > limit) throw new IOException("Still too big once converted");
            if (size >= 0 && target.length() >= size) throw new IOException("It is already smaller than the result");
            Map<String, Object> result = new HashMap<>();
            result.put("uri", "file://" + target.getPath());
            result.put("size", (double) target.length());
            result.put("before", (double) size);
            done = true;
            return result;
        } finally {
            extractor.release();
            source.close();
            if (!done && target != null) target.delete();
        }
    }

    private static ParcelFileDescriptor open(Context context, String uri) throws IOException {
        if (context == null) throw new IOException("Discord is still starting");
        if (uri.startsWith("content:")) {
            ParcelFileDescriptor opened = context.getContentResolver().openFileDescriptor(Uri.parse(uri), "r");
            if (opened == null) throw new IOException("The file can't be opened");
            return opened;
        }
        // Song names often hold # or %, which React Native doesn't always encode.
        String path = uri.startsWith("file://") ? uri.substring(7) : uri;
        File file = new File(path);
        return ParcelFileDescriptor.open(file.exists() ? file : new File(Uri.decode(path)), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    /** A new file in the cache. Yesterday's are deleted: Discord may read a recent one again to retry an upload. */
    private static File target(Context context) throws IOException {
        File dir = new File(context.getCacheDir(), "audio-shrink");
        dir.mkdirs();
        File[] old = dir.listFiles();
        if (old != null) for (File file : old) if (System.currentTimeMillis() - file.lastModified() > KEEP_MS) file.delete();
        return File.createTempFile("song", ".opus", dir);
    }

    private static Map<String, String> tags(ParcelFileDescriptor source) {
        Map<String, String> tags = new LinkedHashMap<>();
        MediaMetadataRetriever reader = new MediaMetadataRetriever();
        try {
            reader.setDataSource(source.getFileDescriptor());
            tag(tags, "TITLE", reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE));
            tag(tags, "ARTIST", reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST));
            tag(tags, "ALBUM", reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM));
        } catch (RuntimeException ignored) {
            // A song without readable tags is still a song.
        }
        try { reader.release(); } catch (Exception ignored) { }
        return tags;
    }

    private static void tag(Map<String, String> tags, String name, String value) {
        if (value != null && !value.trim().isEmpty()) tags.put(name, value.length() > 500 ? value.substring(0, 500) : value);
    }

    private final MediaExtractor extractor;
    private final MediaFormat input;
    private final File target;
    private final Map<String, String> tags;
    private final AudioShrink.Job job;
    private final int bitrate, sourceRate;
    private final MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
    private final ArrayDeque<Future<Encoder>> parts = new ArrayDeque<>();
    private ExecutorService workers;
    private int cores;
    private MediaCodec decoder;
    private Resampler resampler;
    private OggOpus ogg;
    private FileOutputStream file;
    private int rate, channelsIn, channels, encoding = 2;
    private short[] part; // the part being filled, starting with its warm-up
    private int filled, warmUp;
    private long samples;
    private final Watch watch;

    private Converter(MediaExtractor extractor, MediaFormat input, File target, double budget, Map<String, String> tags, AudioShrink.Job job) throws IOException {
        this.extractor = extractor;
        this.input = input;
        this.target = target;
        this.tags = tags;
        this.job = job;
        watch = new Watch(job);
        sourceRate = input.getInteger(MediaFormat.KEY_SAMPLE_RATE);
        int best = input.getInteger(MediaFormat.KEY_CHANNEL_COUNT) > 1 ? STEREO_BITRATE : MONO_BITRATE;
        double seconds = input.containsKey(MediaFormat.KEY_DURATION) ? input.getLong(MediaFormat.KEY_DURATION) / 1e6 : 0;
        double fits = seconds > 0 ? budget * 8 / seconds : best;
        if (fits < MIN_BITRATE) throw new IOException("Too long for your upload limit");
        bitrate = (int) Math.min(best, fits);
        job.encoded.set(0);
        job.total = (long) (seconds * RATE);
    }

    private void run() throws IOException {
        // Half the cores at most: the slow ones of a phone would hold the others back.
        cores = Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() / 2));
        workers = Executors.newFixedThreadPool(cores);
        try {
            decoder = MediaCodec.createDecoderByType(input.getString(MediaFormat.KEY_MIME));
            decoder.configure(input, null, null, 0);
            decoder.start();
            read(input);
            boolean fed = false, decoded = false;
            while (!decoded) {
                int index;
                while (!fed && (index = decoder.dequeueInputBuffer(0)) >= 0) {
                    int size = extractor.readSampleData(decoder.getInputBuffer(index), 0);
                    fed = size < 0;
                    decoder.queueInputBuffer(index, 0, Math.max(size, 0), fed ? 0 : extractor.getSampleTime(), fed ? MediaCodec.BUFFER_FLAG_END_OF_STREAM : 0);
                    if (!fed) extractor.advance();
                }
                index = decoder.dequeueOutputBuffer(info, WAIT_US);
                if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) read(decoder.getOutputFormat());
                else if (index >= 0) {
                    decoded = (info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0;
                    if (info.size > 0) {
                        ByteBuffer data = decoder.getOutputBuffer(index);
                        data.position(info.offset).limit(info.offset + info.size);
                        float[] pcm = floats(data.slice().order(ByteOrder.nativeOrder()));
                        decoder.releaseOutputBuffer(index, false);
                        encode(pcm);
                    } else decoder.releaseOutputBuffer(index, false);
                    watch.moved();
                }
                watch.check();
            }
            if (part == null) throw new IOException("This file has no sound");
            if (resampler != null) queue(resampler.finish());
            long length = samples;
            // Silence up to a whole packet, and one more: the encoder gives its last samples late.
            queue(new float[(int) (960 - length % 960 + 960) * channels]);
            send();
            while (!parts.isEmpty()) write();
            ogg.close(length);
        } finally {
            workers.shutdownNow();
            if (decoder != null) decoder.release();
            if (file != null) file.close();
        }
    }

    /** Stops a conversion that was cancelled, or a codec that no longer answers. */
    static final class Watch {
        private final AudioShrink.Job job;
        private long last = System.nanoTime();

        Watch(AudioShrink.Job job) { this.job = job; }
        void moved() { last = System.nanoTime(); }
        void check() throws IOException {
            if (job.cancelled || Thread.currentThread().isInterrupted()) throw new IOException("Cancelled");
            if (System.nanoTime() - last > STALLED_NS) throw new IOException("The converter stopped answering");
        }
    }

    private void read(MediaFormat format) throws IOException {
        int newRate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE), newChannels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
        if (part != null && (newRate != rate || newChannels != channelsIn)) throw new IOException("The sound format changes midway");
        rate = newRate;
        channelsIn = newChannels;
        encoding = format.containsKey("pcm-encoding") ? format.getInteger("pcm-encoding") : 2;
    }

    /** Any PCM layout to floats, in mono or stereo. */
    private float[] floats(ByteBuffer data) throws IOException {
        int bytes = encoding == 3 ? 1 : encoding == 2 ? 2 : encoding == 21 ? 3 : encoding == 4 || encoding == 22 ? 4 : 0;
        if (bytes == 0) throw new IOException("Unknown sound format " + encoding);
        int frames = data.remaining() / (bytes * channelsIn), out = Math.min(2, channelsIn);
        float[] result = new float[frames * out], frame = new float[channelsIn];
        for (int i = 0, n = 0; i < frames; i++) {
            for (int c = 0; c < channelsIn; c++) frame[c] = sample(data);
            if (channelsIn <= 2) {
                for (int c = 0; c < out; c++) result[n++] = frame[c];
            } else {
                // Surround: front, center and back pair, kept under full volume. The bass channel (3) is dropped, as usual.
                float center = channelsIn == 4 ? 0 : 0.707f * frame[2];
                int back = channelsIn == 4 ? 2 : channelsIn == 5 ? 3 : 4;
                for (int c = 0; c < 2; c++) result[n++] = 0.414f * (frame[c] + center + (back + c < channelsIn ? 0.707f * frame[back + c] : 0));
            }
        }
        return result;
    }

    private float sample(ByteBuffer data) {
        switch (encoding) {
            case 2: return data.getShort() / 32768f;
            case 3: return ((data.get() & 0xff) - 128) / 128f;
            case 4: return data.getFloat();
            case 21: return ((data.get() & 0xff) | (data.get() & 0xff) << 8 | data.get() << 16) / 8388608f;
            default: return data.getInt() / 2147483648f;
        }
    }

    private void encode(float[] pcm) throws IOException {
        if (part == null) {
            channels = Math.min(2, channelsIn);
            if (rate != RATE) resampler = new Resampler(rate, RATE, channels);
            part = new short[(PART + WARM_UP) * channels];
        }
        queue(resampler == null ? pcm : resampler.push(pcm, pcm.length / channels));
    }

    private void queue(float[] pcm) throws IOException {
        for (float value : pcm) {
            if (filled == part.length) send();
            part[filled++] = (short) Math.max(-32768, Math.min(32767, Math.round(value * 32767)));
        }
        samples += pcm.length / channels;
    }

    /** Hands the current part to a worker, and starts the next one. */
    private void send() throws IOException {
        // Songs are decoded faster than they are encoded: wait, instead of keeping all of it in memory.
        if (parts.size() > cores) write();
        parts.add(workers.submit(new Encoder(part, filled, warmUp, channels, bitrate, job)));
        short[] next = new short[part.length];
        warmUp = WARM_UP;
        int overlap = Math.min(filled, WARM_UP * channels);
        System.arraycopy(part, filled - overlap, next, 0, overlap);
        part = next;
        filled = overlap;
    }

    /** Writes the oldest part once it's ready. */
    private void write() throws IOException {
        Encoder done;
        try {
            done = parts.remove().get();
        } catch (InterruptedException e) {
            throw new IOException("Cancelled", e);
        } catch (ExecutionException e) {
            throw e.getCause() instanceof IOException ? (IOException) e.getCause() : new IOException(String.valueOf(e.getCause().getMessage()), e);
        }
        if (ogg == null) {
            file = new FileOutputStream(target);
            ogg = new OggOpus(new BufferedOutputStream(file, 65536), channels, done.preSkip, sourceRate, tags);
        }
        for (byte[] packet : done.packets) ogg.packet(packet);
        watch.moved();
    }
}
