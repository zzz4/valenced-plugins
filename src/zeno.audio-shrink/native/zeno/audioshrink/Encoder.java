package zeno.audioshrink;

import android.media.MediaCodec;
import android.media.MediaFormat;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;

/**
 * Encodes one part of a song to Opus packets. Several run at once, each on its own core.
 * A part starts with the end of the one before it: those packets only warm the encoder up, and are thrown away,
 * so that the next one picks up where the other stopped without a click.
 */
final class Encoder implements Callable<Encoder> {
    static final int RATE = 48000; // the rate Opus works at
    private static final long WAIT_US = 5000;

    final List<byte[]> packets = new ArrayList<>();
    int preSkip = 312; // what Android's encoder uses, unless its header says otherwise

    private final short[] pcm;
    private final int length, warmUp, channels, bitrate;
    private final AudioShrink.Job job;
    private final MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();

    /** @param length values to encode in pcm @param warmUp frames at the start to throw away */
    Encoder(short[] pcm, int length, int warmUp, int channels, int bitrate, AudioShrink.Job job) {
        this.pcm = pcm;
        this.length = length;
        this.warmUp = warmUp;
        this.channels = channels;
        this.bitrate = bitrate;
        this.job = job;
    }

    @Override public Encoder call() throws IOException {
        MediaFormat format = MediaFormat.createAudioFormat("audio/opus", RATE, channels);
        format.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
        format.setInteger("complexity", 6); // a third faster than the default 10, for a difference nobody hears
        MediaCodec codec;
        try {
            codec = MediaCodec.createEncoderByType("audio/opus");
        } catch (IOException | IllegalArgumentException e) {
            throw new IOException("Needs Android 10 or newer", e);
        }
        try {
            codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            codec.start();
            int sent = 0;
            long skip = warmUp;
            boolean fed = false, done = false;
            Converter.Watch watch = new Converter.Watch(job);
            while (!done) {
                int index;
                while (!fed && (index = codec.dequeueInputBuffer(0)) >= 0) {
                    ByteBuffer data = codec.getInputBuffer(index);
                    data.clear();
                    int count = Math.min(length - sent, data.remaining() / (2 * channels) * channels);
                    data.order(ByteOrder.nativeOrder()).asShortBuffer().put(pcm, sent, count);
                    fed = count == 0;
                    codec.queueInputBuffer(index, 0, count * 2, sent / channels * 1000000L / RATE, fed ? MediaCodec.BUFFER_FLAG_END_OF_STREAM : 0);
                    sent += count;
                    watch.moved();
                }
                index = codec.dequeueOutputBuffer(info, WAIT_US);
                if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    ByteBuffer header = codec.getOutputFormat().getByteBuffer("csd-0");
                    if (header != null) readHeader(bytes(header.duplicate()));
                } else if (index >= 0) {
                    done = (info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0;
                    if (info.size > 0) {
                        ByteBuffer data = codec.getOutputBuffer(index);
                        data.position(info.offset).limit(info.offset + info.size);
                        byte[] packet = bytes(data);
                        if ((info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) readHeader(packet);
                        else {
                            int duration = OggOpus.duration(packet);
                            if (skip <= 0) {
                                packets.add(packet);
                                job.encoded.addAndGet(duration);
                            }
                            skip -= duration;
                        }
                    }
                    codec.releaseOutputBuffer(index, false);
                    watch.moved();
                }
                watch.check();
            }
            return this;
        } finally {
            codec.release();
        }
    }

    /** Android wraps OpusHead in its own format since Android 10: find it, then take the samples to skip at the start. */
    private void readHeader(byte[] data) {
        byte[] magic = {'O', 'p', 'u', 's', 'H', 'e', 'a', 'd'};
        for (int i = 0; i + 12 <= data.length; i++) {
            int k = 0;
            while (k < 8 && data[i + k] == magic[k]) k++;
            if (k == 8) { preSkip = (data[i + 10] & 0xff) | (data[i + 11] & 0xff) << 8; return; }
        }
    }

    private static byte[] bytes(ByteBuffer data) {
        byte[] out = new byte[data.remaining()];
        data.get(out);
        return out;
    }
}
