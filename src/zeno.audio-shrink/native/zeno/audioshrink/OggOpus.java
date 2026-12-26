package zeno.audioshrink;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.Charset;
import java.util.Map;

/** Writes Opus packets as an .opus file (RFC 7845). Android's own MediaMuxer drops the title and artist. */
final class OggOpus {
    private static final int[] CRC = new int[256];
    static {
        for (int i = 0; i < 256; i++) {
            int r = i << 24;
            for (int j = 0; j < 8; j++) r = (r << 1) ^ (r < 0 ? 0x04c11db7 : 0);
            CRC[i] = r;
        }
    }

    private final OutputStream file;
    private final ByteArrayOutputStream lacing = new ByteArrayOutputStream(), body = new ByteArrayOutputStream();
    private final int preSkip;
    private int page;
    private long samples;

    OggOpus(OutputStream file, int channels, int preSkip, int inputRate, Map<String, String> tags) throws IOException {
        this.file = file;
        this.preSkip = preSkip;
        add(little(19).put(ascii("OpusHead")).put((byte) 1).put((byte) channels).putShort((short) preSkip).putInt(inputRate).putShort((short) 0).put((byte) 0).array());
        flush(2, 0);
        ByteArrayOutputStream comments = new ByteArrayOutputStream();
        comments.write(ascii("OpusTags"));
        text(comments, "Audio Shrink");
        comments.write(little(4).putInt(tags.size()).array());
        for (Map.Entry<String, String> tag : tags.entrySet()) text(comments, tag.getKey() + "=" + tag.getValue());
        add(comments.toByteArray());
        flush(0, 0);
    }

    void packet(byte[] data) throws IOException {
        int segments = data.length / 255 + 1;
        // Pages of about a second, closed only when another packet follows: the last one carries the end flag.
        if (lacing.size() + segments > 255 || body.size() > 24000) flush(0, samples);
        add(data);
        samples += duration(data);
    }

    /** @param length samples of real audio at 48 kHz, so players skip the padding of the last packet */
    void close(long length) throws IOException {
        flush(4, Math.min(samples, length + preSkip));
        file.close();
    }

    /** Samples in a packet, from its first bytes (RFC 6716, section 3.1). */
    static int duration(byte[] data) {
        int toc = data[0] & 0xff, config = toc >> 3;
        int frame = config >= 16 ? 120 << (config & 3) : config >= 12 ? 480 << (config & 1) : (config & 3) == 3 ? 2880 : 480 << (config & 3);
        return frame * ((toc & 3) == 0 ? 1 : (toc & 3) < 3 ? 2 : data[1] & 63);
    }

    private void add(byte[] data) {
        for (int left = data.length; left >= 0; left -= 255) lacing.write(Math.min(left, 255));
        body.write(data, 0, data.length);
    }

    private void flush(int flags, long position) throws IOException {
        ByteBuffer b = little(27 + lacing.size() + body.size());
        b.put(ascii("OggS")).put((byte) 0).put((byte) flags).putLong(position).putInt(0x5a454e4f).putInt(page++).putInt(0);
        b.put((byte) lacing.size()).put(lacing.toByteArray()).put(body.toByteArray());
        int crc = 0;
        for (byte x : b.array()) crc = (crc << 8) ^ CRC[((crc >>> 24) ^ x) & 0xff];
        b.putInt(22, crc);
        file.write(b.array());
        lacing.reset();
        body.reset();
    }

    private static ByteBuffer little(int size) { return ByteBuffer.allocate(size).order(ByteOrder.LITTLE_ENDIAN); }
    private static byte[] ascii(String s) { return s.getBytes(Charset.forName("UTF-8")); }
    private static void text(ByteArrayOutputStream to, String s) throws IOException {
        to.write(little(4).putInt(ascii(s).length).array());
        to.write(ascii(s));
    }
}
