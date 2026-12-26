package zeno.streampreview;

import java.lang.reflect.Method;
import java.nio.ByteBuffer;

/** A small copy of a WebRTC video frame, as ARGB pixels. WebRTC is only in the app, so it is called by name. */
final class Frame {
    final int[] pixels;
    final int width, height, rotation;
    long time;
    boolean beside; // one app next to Discord, without Discord in it

    private Frame(int[] pixels, int width, int height, int rotation) {
        this.pixels = pixels;
        this.width = width;
        this.height = height;
        this.rotation = rotation;
    }

    /** On the capture thread: only reads the image, as the stream waits for it. {@link #convert} does the rest. */
    static Frame.Raw grab(Object videoFrame, int longest) throws Exception {
        Object buffer = call(videoFrame, "getBuffer");
        int w = (Integer) call(buffer, "getWidth"), h = (Integer) call(buffer, "getHeight");
        double scale = Math.min(1, (double) longest / Math.max(w, h));
        int sw = Math.max(2, (int) (w * scale) & ~1), sh = Math.max(2, (int) (h * scale) & ~1);
        Object small = method(buffer, "cropAndScale", 6).invoke(buffer, 0, 0, w, h, sw, sh);
        try {
            return new Raw(call(small, "toI420"), sw, sh, (Integer) call(videoFrame, "getRotation"));
        } finally {
            call(small, "release");
        }
    }

    static final class Raw {
        private final Object i420;
        private final int width, height, rotation;

        private Raw(Object i420, int width, int height, int rotation) {
            this.i420 = i420;
            this.width = width;
            this.height = height;
            this.rotation = rotation;
        }

        Frame convert() throws Exception {
            try {
                int[] pixels = toArgb((ByteBuffer) call(i420, "getDataY"), (Integer) call(i420, "getStrideY"),
                        (ByteBuffer) call(i420, "getDataU"), (Integer) call(i420, "getStrideU"),
                        (ByteBuffer) call(i420, "getDataV"), (Integer) call(i420, "getStrideV"), width, height);
                return new Frame(pixels, width, height, rotation);
            } finally {
                call(i420, "release");
            }
        }
    }

    static int size(Object videoFrame, String getter) throws Exception { return (Integer) call(videoFrame, getter); }

    /** BT.601, limited range: what WebRTC gives. */
    static int[] toArgb(ByteBuffer y, int strideY, ByteBuffer u, int strideU, ByteBuffer v, int strideV, int width, int height) {
        int[] out = new int[width * height];
        byte[] ys = new byte[width], us = new byte[(width + 1) / 2], vs = new byte[(width + 1) / 2];
        for (int row = 0, i = 0; row < height; row++) {
            read(y, row * strideY, ys);
            if (row % 2 == 0) {
                read(u, row / 2 * strideU, us);
                read(v, row / 2 * strideV, vs);
            }
            for (int col = 0; col < width; col++, i++) {
                int luma = 298 * ((ys[col] & 0xff) - 16) + 128;
                int cb = (us[col >> 1] & 0xff) - 128, cr = (vs[col >> 1] & 0xff) - 128;
                out[i] = 0xff000000 | clamp(luma + 409 * cr) << 16 | clamp(luma - 100 * cb - 208 * cr) << 8 | clamp(luma + 516 * cb);
            }
        }
        return out;
    }

    private static void read(ByteBuffer from, int position, byte[] row) {
        ByteBuffer view = from.duplicate();
        view.position(position);
        view.get(row);
    }

    private static int clamp(int value) { return Math.max(0, Math.min(255, value >> 8)); }

    private static Object call(Object target, String name) throws Exception { return method(target, name, 0).invoke(target); }

    private static Method method(Object target, String name, int parameters) throws NoSuchMethodException {
        for (Method method : target.getClass().getMethods()) {
            if (method.getName().equals(name) && method.getParameterTypes().length == parameters) {
                method.setAccessible(true);
                return method;
            }
        }
        throw new NoSuchMethodException(target.getClass().getName() + "." + name);
    }
}
