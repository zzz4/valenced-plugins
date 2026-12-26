package zeno.audioshrink;

/** Changes the sample rate of interleaved audio with a windowed sinc filter. Opus only takes 48 kHz, most songs are 44.1 kHz. */
final class Resampler {
    private final int channels, up, down, taps;
    private final float[][] bank; // one filter per position between two input samples
    private float[] pending;      // input frames the next outputs still need
    private int frames;
    private long phase;
    private long in, out;

    Resampler(int from, int to, int channels) {
        int a = from, b = to;
        while (b != 0) { int t = a % b; a = b; b = t; }
        this.channels = channels;
        up = to / a;
        down = from / a;
        double cutoff = 0.95 * Math.min(1, (double) to / from);
        taps = 2 * (int) Math.ceil(16 / Math.min(1, (double) to / from));
        bank = new float[up][taps];
        for (int p = 0; p < up; p++) {
            double sum = 0;
            double[] h = new double[taps];
            for (int k = 0; k < taps; k++) {
                double x = k - (taps / 2 - 1) - (double) p / up;
                double s = x == 0 ? 1 : Math.sin(Math.PI * cutoff * x) / (Math.PI * cutoff * x);
                double w = Math.PI * x / (taps / 2);
                h[k] = Math.abs(x) > taps / 2 ? 0 : s * (0.42 + 0.5 * Math.cos(w) + 0.08 * Math.cos(2 * w));
                sum += h[k];
            }
            for (int k = 0; k < taps; k++) bank[p][k] = (float) (h[k] / sum);
        }
        frames = taps / 2 - 1; // silence before the first sample
        pending = new float[(frames + 8192) * channels];
    }

    /** Takes interleaved frames and returns the ones that are ready. */
    float[] push(float[] samples, int count) {
        in += count;
        return run(samples, count, Long.MAX_VALUE);
    }

    float[] finish() {
        return run(new float[taps * channels], taps, (in * up + down - 1) / down);
    }

    private float[] run(float[] samples, int count, long total) {
        if ((frames + count) * channels > pending.length) pending = java.util.Arrays.copyOf(pending, (frames + count) * channels * 2);
        System.arraycopy(samples, 0, pending, frames * channels, count * channels);
        frames += count;
        float[] result = new float[(int) (((long) frames * up) / down + 2) * channels];
        int start = 0, n = 0;
        while (start + taps <= frames && out < total) {
            float[] h = bank[(int) phase];
            for (int c = 0; c < channels; c++) {
                float sum = 0;
                for (int k = 0, i = start * channels + c; k < taps; k++, i += channels) sum += pending[i] * h[k];
                result[n++] = sum;
            }
            out++;
            phase += down;
            start += (int) (phase / up);
            phase %= up;
        }
        // With a big step down, the next output can start past what has arrived so far.
        int used = Math.min(start, frames);
        phase += (long) (start - used) * up;
        System.arraycopy(pending, used * channels, pending, 0, (frames - used) * channels);
        frames -= used;
        return java.util.Arrays.copyOf(result, n);
    }
}
